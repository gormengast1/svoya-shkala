import { useCallback, useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useChrome } from '../chrome.tsx';
import { MeCtx, useNav } from '../nav.tsx';
import { PickFile, percent } from '../reader/OpenBook.tsx';
import { fingerprint, getFile, getPlace, putFile, putPlace, type Place } from '../reader/storage.ts';
import { TROUBLE, type Trouble } from '../reader/types.ts';
import { getPrefs, setPrefs, type Prefs } from '../reader/look.ts';
import { Contents, LookSheet } from '../reader/Sheets.tsx';
import type { Chapter } from '../reader/engine.ts';
import { api } from '../api/index.ts';
import { report } from '../report.ts';
import { bump } from '../store.ts';
import { haptic, inTelegram, onReturn, openLink, paintChrome, tg } from '../tg.ts';
import { applyTheme } from '../theme.ts';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { tr } from '../i18n.ts';

type Engine = typeof import('../reader/engine.ts');
type State = 'opening' | 'reading' | 'damaged' | 'lost' | 'offline' | Trouble;

const KNOWS = 'kk.reader.menu';
const HEAL = 30_000; // чаще сама книга заново не открывается: значит, дело не в сворачивании
const AWAKE = 5 * 60_000; // столько после последней страницы экран не гаснет
const TEXT: Partial<Record<State, string>> = {
  ...TROUBLE,
  damaged: tr('Файл повреждён, видна только часть книги'),
  lost: tr('Файла больше нет в телефоне'),
  offline: tr('Нет связи. Проверь интернет и попробуй ещё раз'),
};


const ask = (text: string) =>
  new Promise<boolean>((done) => (inTelegram && tg?.showConfirm ? tg.showConfirm(text, done) : done(window.confirm(text))));

// Открыл книгу, значит, читает: она появится в «Читаю сейчас». Прочитанную не трогаем. Нет связи: в другой раз
async function begin(id: string) {
  const now = (await api.books()).items.find((b) => b.id === id)?.status;
  if (now !== 'done' && now !== 'in_progress') await api.setBook(id, { status: 'in_progress' });
}

// Книга и место живут только в этом телефоне, страницы на полке читалка не меняет.
export function Reader({ id, file: picked }: { id: string; file?: File }) {
  const nav = useNav();
  const toast = useToast();
  const uid = useContext(MeCtx)!.id;
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLElement>(null);
  const shown = useRef<ReturnType<Engine['createView']> | null>(null);
  const goOn = useRef<(() => void) | null>(null); // «Читать, что есть»
  const [file, setFile] = useState<File | null>(picked ?? null);
  const [tries, setTries] = useState(0);
  const [state, setState] = useState<State>('opening');
  const [slow, setSlow] = useState(false);
  const [at, setAt] = useState<{ fraction: number; chapter: string } | null>(null);
  const [lostAt, setLostAt] = useState<number | null>(null);
  const [prefs, putPrefs] = useState(getPrefs);
  const [bars, setBars] = useState(() => !localStorage.getItem(KNOWS)); // пока сам не открывал меню, показываем его сразу
  const [sheet, setSheet] = useState<'look' | 'toc' | null>(null);
  const [about, setAbout] = useState<{ title: string; toc: Chapter[] }>({ title: '', toc: [] });
  const [chapter, setChapter] = useState<string | null>(null); // адрес текущей главы
  const [from, setFrom] = useState<{ cfi: string; fraction: number } | null>(null); // откуда прыгнули
  const [end, setEnd] = useState<'whole' | 'cut' | null>(null);
  const kept = useRef(false); // файл уже лежит в телефоне
  const healed = useRef(0);
  const here = useRef<{ cfi: string; fraction: number } | null>(null);
  const awake = useRef<() => void>(() => {});
  useChrome({ back: end ? () => setEnd(null) : nav.pop });

  const look = useCallback((p: Prefs) => {
    const css = getComputedStyle(screen.current!);
    const v = (name: string) => css.getPropertyValue(name).trim();
    paintChrome(v('--bg'));
    return { ...p, bg: v('--bg'), ink: v('--ink'), dark: v('color-scheme') === 'dark' };
  }, []);
  const prefsNow = useRef(prefs);
  prefsNow.current = prefs;
  // настройку сменили здесь или тему в Telegram, пока приложение было свёрнуто
  useEffect(() => {
    const paint = () => shown.current?.look(look(prefs));
    if (state === 'reading') paint();
    const watch = new MutationObserver(paint);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-black'] });
    return () => watch.disconnect();
  }, [prefs, look, state]);
  useEffect(() => applyTheme, []); // шапке Telegram вернуть цвет приложения

  useEffect(() => {
    let alive = true;
    let close = () => {};
    const timer = window.setTimeout(() => alive && setSlow(true), 1000);
    setState('opening');
    setAt(null);
    setEnd(null);

    async function start() {
      const place = await getPlace(uid, id).catch(() => undefined);
      const stored = file && !kept.current ? undefined : await getFile(uid, id).catch(() => undefined);
      if (!alive) return;
      if (!stored && (!file || kept.current)) {
        setLostAt(place?.fraction ?? null);
        return setState('lost');
      }

      let engine: Engine;
      try {
        engine = await import('../reader/engine.ts');
      } catch {
        return alive && setState('offline');
      }
      // Читаем файл один раз: Android может закрыть доступ к выбранному файлу в любой момент
      let blob: Blob;
      let opened: Awaited<ReturnType<Engine['openBook']>>;
      let hash: string;
      try {
        blob = stored?.blob ?? new Blob([await file!.arrayBuffer()]);
        opened = await engine.openBook(blob);
        hash = stored?.hash ?? (await fingerprint(uid, blob));
      } catch (e) {
        return alive && setState(((e as { code?: Trouble }).code as Trouble | undefined) ?? 'unreadable');
      }
      const { book } = opened;
      if (!alive) return book.destroy?.();
      if (opened.damaged && !stored) {
        close = () => book.destroy?.();
        setState('damaged');
        await new Promise<void>((r) => (goOn.current = r));
        if (!alive) return;
        setState('opening');
      }

      setAbout({ title: engine.titleOf(book), toc: engine.chapters(book) });
      const v = engine.createView(box.current!);
      let up = false; // первая страница уже показана
      let sick = false;
      // iPhone выбрасывает из памяти файл, пока приложение свёрнуто: открываем книгу заново на том же месте
      const heal = () => {
        if (!alive) return;
        if (!up) return void (sick = true);
        if (Date.now() - healed.current < HEAL) return toast({ bad: true, text: tr('Эта глава не открылась. Попробуй перейти к другой') });
        healed.current = Date.now();
        report('Читалка: файл пропал из памяти, открыли заново');
        setTries((n) => n + 1);
      };
      v.view.addEventListener('broken', heal);
      v.view.addEventListener('end', () => setEnd(opened.damaged ? 'cut' : 'whole'));
      const offReturn = onReturn(() => {
        if (!up || !alive) return;
        v.view.renderer.settle();
        awake.current();
        const late = new Promise((_, no) => window.setTimeout(no, 3000));
        Promise.race([blob.slice(0, 1).arrayBuffer(), late]).catch(heal);
      });
      shown.current = v;
      close = () => {
        shown.current = null;
        offReturn();
        v.close();
      };
      v.view.addEventListener('relocate', (e) => {
        const d = (e as CustomEvent<import('../reader/foliate/view.js').Relocated>).detail;
        if (!Number.isFinite(d.fraction)) return; // окно без размера: места не посчитать
        const same = here.current?.cfi === d.cfi; // простое касание движок тоже считает жестом
        here.current = { cfi: d.cfi, fraction: d.fraction };
        setAt({ fraction: d.fraction, chapter: d.tocItem?.label?.trim() ?? '' });
        setChapter(d.tocItem?.href ?? null);
        // место меняет только сам человек, а не открытие, поворот экрана или переход по ссылке
        if (!up || same || (d.reason !== 'page' && d.reason !== 'snap')) return;
        void save({ cfi: d.cfi, fraction: d.fraction, hash, at: Date.now() });
        setBars(false);
        setFrom(null);
        awake.current();
      });
      v.view.addEventListener('external-link', (e) => {
        const { href } = (e as CustomEvent<{ href: string }>).detail;
        if (!/^https?:\/\//i.test(href)) return;
        void ask(tr('Открыть ссылку из книги?')).then((ok) => ok && openLink(href));
      });
      v.view.addEventListener('link', () => setFrom(here.current)); // ссылка внутри книги: покажем, как вернуться
      v.view.addEventListener('load', (e) => {
        const { doc } = (e as CustomEvent<{ doc: Document }>).detail;
        doc.addEventListener('keydown', keys);
        doc.addEventListener('click', (c) => {
          if ((c.target as Element).closest('a[href]') || !doc.getSelection()?.isCollapsed) return;
          const left = doc.defaultView!.frameElement!.getBoundingClientRect().left;
          turn(left + c.clientX);
        });
      });

      try {
        await v.show(book, look(prefsNow.current));
        await restore(v.view, place, hash);
        if (sick) throw new Error();
        up = true;
      } catch {
        if (!alive) return;
        close();
        report('Читалка: книга разобралась, но не показалась');
        return setState('unreadable');
      }
      if (!alive) return;
      setState('reading');
      void begin(id).then(bump, () => {});
      awake.current();
      const other = !!place && place.hash !== hash;
      if (other) toast({ text: tr('Это другой файл. Открыли примерно на том же месте') });
      if (!stored)
        putFile(uid, id, { blob, hash }).then(
          () => {
            kept.current = true;
            if (alive && !other) toast({ text: tr('Книга сохранилась на устройстве') });
            void navigator.storage?.persist?.().catch(() => {});
          },
          (e) => {
            const full = (e as Error | null)?.name === 'QuotaExceededError';
            if (!full) report('Читалка: файл не записался в телефон');
            if (alive) toast({ bad: true, text: full ? tr('Книга открыта, но в телефоне не сохранится: мало места') : tr('Книга открыта, но в телефоне не сохранилась') });
          },
        );
    }
    const save = (p: Place) =>
      putPlace(uid, id, p).catch(() => report('Читалка: место не записалось в телефон'));

    window.addEventListener('keydown', keys);
    start().catch(() => {
      if (!alive) return;
      report('Читалка: неожиданный сбой при открытии');
      setState('unreadable');
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.removeEventListener('keydown', keys);
      close();
      bump(); // на карточке другой процент
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, id, file, tries]);

  // Пока читают, экран не гаснет. Отложил телефон — через пять минут гаснет как обычно
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    let timer: number | undefined;
    const free = () => {
      void lock?.release().catch(() => {});
      lock = null;
    };
    let gone = false;
    awake.current = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(free, AWAKE);
      if (document.hidden) return;
      navigator.wakeLock?.request('screen').then((l) => (free(), gone ? void l.release() : (lock = l)), () => {});
    };
    return () => {
      gone = true;
      window.clearTimeout(timer);
      free();
      awake.current = () => {};
    };
  }, []);

  // На компьютере листают клавишами
  const keys = useCallback((e: KeyboardEvent) => {
    const v = shown.current?.view;
    if (!v || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest?.('input, .sheet')) return;
    if (e.key === 'ArrowLeft') void v.goLeft();
    else if (e.key === 'ArrowRight') void v.goRight();
    else if (e.key === 'PageUp') void v.prev();
    else if (e.key === 'PageDown') void v.next();
    else return;
    e.preventDefault();
  }, []);

  const menu = useCallback(() => {
    try {
      localStorage.setItem(KNOWS, '1');
    } catch {
      /* места нет: в другой раз снова покажем меню сразу */
    }
    setBars((on) => !on);
  }, []);

  const turn = useCallback((x: number) => {
    const r = box.current?.getBoundingClientRect();
    const v = shown.current?.view;
    if (!r || !v) return;
    const part = (x - r.left) / r.width;
    if (part < 0.35) void v.goLeft();
    else if (part > 0.65) void v.goRight();
    else menu();
  }, []);

  const change = (p: Prefs) => (haptic.select(), setPrefs(p), putPrefs(p));
  // прыжок по книге: место не меняем, пока там не начали читать
  const jump = (go: () => Promise<unknown>) => {
    setFrom((was) => was ?? here.current);
    void go();
  };
  const back = () => {
    if (from) void shown.current?.view.goTo(from.cfi);
    setFrom(null);
  };
  const finish = () => (nav.pop(), nav.log(id));
  const pick = (f: File) => ((kept.current = false), setSlow(false), setFile(f), setTries((n) => n + 1));
  const text = state === 'lost' && lostAt != null ? tr('Файла больше нет в телефоне. Место сохранено: {0}%', percent(lostAt)) : TEXT[state];

  return (
    <main
      ref={screen}
      className="reader"
      data-theme={prefs.paper === 'auto' ? undefined : prefs.paper === 'black' ? 'dark' : prefs.paper === 'soft' ? 'light' : prefs.paper}
      data-black={prefs.paper === 'black' ? '' : undefined}
      data-paper={prefs.paper === 'soft' ? 'soft' : undefined}
    >
      {bars && !end && state === 'reading' && (
        <div className="bar head">
          <h1 className="ell grow">{about.title}</h1>
          <button className="ib" aria-label={tr('Настройки чтения')} aria-haspopup="dialog" onClick={() => setSheet('look')}><span className="aa" aria-hidden="true">{tr('Аа')}</span></button>
          {about.toc.length > 1 && <button className="ib" aria-label={tr('Оглавление')} aria-haspopup="dialog" onClick={() => setSheet('toc')}><Icon name="list" /></button>}
        </div>
      )}
      <div ref={box} className="page" onClick={(e) => turn(e.clientX)} aria-busy={state === 'opening'} />
      <div className="foot note">
        <span className="ell grow">{at?.chapter}</span>
        {at && <span>{percent(at.fraction)}%</span>}
      </div>
      {bars && !end && state === 'reading' && at && (
        <div className="bar tail">
          {from && <button className="link" onClick={back}>{tr('Вернуться на {0}%', percent(from.fraction))}</button>}
          <Slider at={at.fraction} chapter={at.chapter} go={(f) => jump(() => shown.current!.view.goToFraction(f))} />
        </div>
      )}
      <button className="sr" disabled={state !== 'reading'} onClick={() => void shown.current?.view.prev()}>{tr('Предыдущая страница')}</button>
      <button className="sr" disabled={state !== 'reading'} onClick={() => void shown.current?.view.next()}>{tr('Следующая страница')}</button>
      <button className="sr" disabled={state !== 'reading'} aria-expanded={bars} onClick={menu}>{tr('Меню книги')}</button>
      {sheet === 'look' && <LookSheet prefs={prefs} onChange={change} onClose={() => setSheet(null)} />}
      {sheet === 'toc' && <Contents items={about.toc} now={chapter} onClose={() => setSheet(null)} onPick={(href) => (setSheet(null), jump(() => shown.current!.view.goTo(href)))} />}
      {end && (
        <div className="over-page">
          <h2>{end === 'cut' ? tr('Файл обрывается здесь') : tr('Конец книги')}</h2>
          {end === 'whole' && <button className="btn btn-main" onClick={finish}>{tr('Дочитал')}</button>}
          <button className="btn" onClick={nav.pop}>{tr('Закрыть книгу')}</button>
          <button className="link" onClick={() => setEnd(null)}>{tr('Вернуться к тексту')}</button>
        </div>
      )}
      {state === 'opening' && slow && (
        <div className="over-page" role="status">
          <p>{tr('Открываем книгу…')}</p>
          <button className="btn" onClick={nav.pop}>{tr('Отмена')}</button>
        </div>
      )}
      {text && (
        <div className="over-page" role="alert">
          <p className="t16">{text}</p>
          {state === 'damaged' && <button className="btn btn-main" onClick={() => goOn.current?.()}>{tr('Читать, что есть')}</button>}
          {state === 'offline'
            ? <button className="btn" onClick={() => setTries((n) => n + 1)}>{tr('Ещё раз')}</button>
            : <PickFile text={state === 'lost' ? tr('Выбрать файл') : tr('Выбрать другой')} onPick={pick} />}
        </div>
      )}
    </main>
  );
}

// Ползунок по всей книге. Переходим, когда палец остановился: иначе каждая глава по пути грузилась бы
function Slider({ at, chapter, go }: { at: number; chapter: string; go: (f: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => setDrag(null), [at]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const value = drag ?? Math.round(at * 1000);
  const text = `${percent(value / 1000)}%`;
  return (
    <>
      <div className="row note"><span className="ell grow">{drag == null ? chapter : ''}</span><span>{text}</span></div>
      <input
        type="range" className="slide" min={0} max={1000} step={1} value={value} aria-label={tr('Место в книге')} aria-valuetext={text}
        style={{ '--w': `${value / 10}%` } as CSSProperties}
        onChange={(e) => {
          const n = Number(e.target.value);
          setDrag(n);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => go(Math.min(0.9999, n / 1000)), 250);
        }}
      />
    </>
  );
}

async function restore(view: import('../reader/foliate/view.js').View, place: Place | undefined, hash: string) {
  if (!place) return view.init({});
  if (place.hash === hash) {
    try {
      return await view.init({ lastLocation: place.cfi });
    } catch {
      report('Читалка: точное место не нашлось, открыли по доле');
    }
  }
  await view.goToFraction(place.fraction);
}
