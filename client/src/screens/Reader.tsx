import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useChrome } from '../chrome.tsx';
import { MeCtx, useNav } from '../nav.tsx';
import { PickFile, percent } from '../reader/OpenBook.tsx';
import { fingerprint, getFile, getPlace, putFile, putPlace, type Place } from '../reader/storage.ts';
import { TROUBLE, type Trouble } from '../reader/types.ts';
import { api } from '../api/index.ts';
import { dec } from '../format.ts';
import { report } from '../report.ts';
import { bump } from '../store.ts';
import { openLink, tg, inTelegram } from '../tg.ts';
import { useToast } from '../ui/Toast.tsx';
import { tr } from '../i18n.ts';

type Engine = typeof import('../reader/engine.ts');
type State = 'opening' | 'reading' | 'damaged' | 'lost' | 'offline' | Trouble;

const SIZE = 18;
const TEXT: Partial<Record<State, string>> = {
  ...TROUBLE,
  damaged: tr('Файл повреждён, видна только часть книги'),
  lost: tr('Файла больше нет в телефоне'),
  offline: tr('Нет связи. Проверь интернет и попробуй ещё раз'),
};

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const ask = (text: string) =>
  new Promise<boolean>((done) => (inTelegram && tg?.showConfirm ? tg.showConfirm(text, done) : done(window.confirm(text))));

// Открыл книгу, значит, читает: она появится в «Читаю сейчас». Прочитанную не трогаем. Нет связи: в другой раз
async function begin(id: string) {
  const now = (await api.books()).items.find((b) => b.id === id)?.status;
  if (now !== 'done' && now !== 'in_progress') await api.setBook(id, { status: 'in_progress' });
}

// Пробная читалка: книга и место живут только в этом телефоне, страницы на полке она не меняет.
export function Reader({ id, file: picked }: { id: string; file?: File }) {
  const nav = useNav();
  const toast = useToast();
  const uid = useContext(MeCtx)!.id;
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<ReturnType<Engine['createView']> | null>(null);
  const goOn = useRef<(() => void) | null>(null); // «Читать, что есть»
  const [file, setFile] = useState<File | null>(picked ?? null);
  const [tries, setTries] = useState(0);
  const [state, setState] = useState<State>('opening');
  const [slow, setSlow] = useState(false);
  const [at, setAt] = useState<{ fraction: number; chapter: string } | null>(null);
  const [lostAt, setLostAt] = useState<number | null>(null);
  useChrome({ back: nav.pop });

  useEffect(() => {
    let alive = true;
    let close = () => {};
    const started = performance.now();
    const timer = window.setTimeout(() => alive && setSlow(true), 1000);
    setState('opening');
    setAt(null);

    async function start() {
      const place = await getPlace(uid, id).catch(() => undefined);
      const stored = file ? undefined : await getFile(uid, id).catch(() => undefined);
      if (!alive) return;
      if (!file && !stored) {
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

      const v = engine.createView(box.current!);
      shown.current = v;
      close = () => {
        shown.current = null;
        v.close();
      };
      v.view.addEventListener('relocate', (e) => {
        const d = (e as CustomEvent<import('../reader/foliate/view.js').Relocated>).detail;
        setAt({ fraction: d.fraction, chapter: d.tocItem?.label?.trim() ?? '' });
        // место меняет только сам человек, а не открытие, поворот экрана или переход по ссылке
        if (d.reason === 'page' || d.reason === 'snap') void save({ cfi: d.cfi, fraction: d.fraction, hash, at: Date.now() });
      });
      v.view.addEventListener('external-link', (e) => {
        const { href } = (e as CustomEvent<{ href: string }>).detail;
        if (!/^https?:\/\//i.test(href)) return;
        void ask(tr('Открыть ссылку из книги?')).then((ok) => ok && openLink(href));
      });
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
        await v.show(book, { bg: css('--bg'), ink: css('--ink'), dark: document.documentElement.dataset.theme === 'dark' }, SIZE);
        await restore(v.view, place, hash);
      } catch {
        if (!alive) return;
        close();
        report('Читалка: книга разобралась, но не показалась');
        return setState('unreadable');
      }
      if (!alive) return;
      setState('reading');
      void begin(id).then(bump, () => {});
      const sec = dec(Math.round((performance.now() - started) / 100) / 10);
      if (stored) toast({ text: tr('Открылась за {0} с', sec) });
      else
        putFile(uid, id, { blob, hash }).then(
          () => {
            if (alive) toast({ text: tr('Открылась за {0} с и сохранилась на устройстве', sec) });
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

  // На компьютере листают клавишами
  const keys = useCallback((e: KeyboardEvent) => {
    const v = shown.current?.view;
    if (!v || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') void v.goLeft();
    else if (e.key === 'ArrowRight') void v.goRight();
    else if (e.key === 'PageUp') void v.prev();
    else if (e.key === 'PageDown') void v.next();
    else return;
    e.preventDefault();
  }, []);

  const turn = useCallback((x: number) => {
    const r = box.current?.getBoundingClientRect();
    const v = shown.current?.view;
    if (!r || !v) return;
    const part = (x - r.left) / r.width;
    if (part < 0.35) void v.goLeft();
    else if (part > 0.65) void v.goRight();
  }, []);

  const pick = (f: File) => (setSlow(false), setFile(f), setTries((n) => n + 1));
  const text = state === 'lost' && lostAt != null ? tr('Файла больше нет в телефоне. Место сохранено: {0}%', percent(lostAt)) : TEXT[state];

  return (
    <main className="reader">
      <div ref={box} className="page" onClick={(e) => turn(e.clientX)} aria-busy={state === 'opening'} />
      <div className="foot note">
        <span className="ell grow">{at?.chapter}</span>
        {at && <span>{percent(at.fraction)}%</span>}
      </div>
      <button className="sr" disabled={state !== 'reading'} onClick={() => void shown.current?.view.prev()}>{tr('Предыдущая страница')}</button>
      <button className="sr" disabled={state !== 'reading'} onClick={() => void shown.current?.view.next()}>{tr('Следующая страница')}</button>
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
