import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type ImportStatus } from '../api/index.ts';
import { isPassing } from '../api/outbox.ts';
import { useChrome } from '../chrome.tsx';
import { films, num } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { bump } from '../store.ts';
import { haptic, openLink } from '../tg.ts';
import { LinkRow, Sec } from '../ui/Bits.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { tr } from '../i18n.ts';

const KEY = 'kk.import';

// Импорт Letterboxd: ZIP из настроек Letterboxd → сервер разбирает сразу, сопоставляет в фоне.
export function Import() {
  const nav = useNav();
  const file = useRef<HTMLInputElement>(null);
  const [st, setSt] = useState<ImportStatus | null>(null);
  const [id, setId] = useState<string | null>(() => localStorage.getItem(KEY));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  useChrome({
    back: nav.pop,
    main: !id ? { text: busy ? tr('Загружаем…') : tr('Выбрать ZIP'), onClick: () => file.current?.click(), progress: busy } : null,
  });

  // пока импорт идёт — спрашиваем статус каждые 2 секунды
  useEffect(() => {
    if (!id) return;
    let alive = true;
    let t: number | undefined;
    const poll = async () => {
      try {
        const s = await api.importStatus(id);
        if (!alive) return;
        setSt(s);
        if (s.status === 'done') {
          haptic.ok();
          bump();
        } else if (s.status !== 'failed') t = window.setTimeout(poll, 2000);
      } catch (e) {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 404) again(); // номер переноса остался от другого аккаунта
        else if (isPassing(e)) t = window.setTimeout(poll, 5000); // связь моргнула: перенос на сервере идёт дальше
        else setErr(e);
      }
    };
    void poll();
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [id]);

  async function upload(f: File) {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.importFile(f);
      localStorage.setItem(KEY, r.id);
      setId(r.id);
    } catch (e) {
      haptic.fail();
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  function again() {
    localStorage.removeItem(KEY);
    setId(null);
    setSt(null);
  }

  const pct = st && st.total ? Math.round((st.matched / st.total) * 100) : 0;

  return (
    <main className="screen">
      <h1>{tr('Перенос из Letterboxd')}</h1>

      {!id && (
        <>
          <div className="list">
            {[tr('Открой настройки Letterboxd, раздел Data'), tr('Нажми Export your data и сохрани файл ZIP'), tr('Выбери этот файл здесь, распаковывать не нужно')].map((t, i) => (
              <div key={t}>
                <span className="serif t24" style={{ width: 28 }}>{i + 1}</span>
                <span className="grow t16">{t}</span>
              </div>
            ))}
          </div>
          <div className="btns">
            <button className="btn" onClick={() => openLink('https://letterboxd.com/settings/data/')}>{tr('Открыть Letterboxd')}</button>
          </div>
          <p className="note">{tr('Переедут дневник, оценки, рецензии, любимые, «Нравится», «Хочу посмотреть» и списки. Если перенести тот же файл ещё раз, повторов не будет.')}</p>
        </>
      )}

      <input
        ref={file}
        type="file"
        accept=".zip,application/zip"
        className="sr"
        aria-label={tr('ZIP из Letterboxd')}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
          e.target.value = '';
        }}
      />

      {err ? <ErrorBox error={err} /> : null}

      {st && (
        <section className="card" aria-live="polite">
          <b>{st.status === 'done' ? tr('Готово') : st.status === 'failed' ? tr('Не получилось') : tr('Переносим')}</b>
          <span className="row" style={{ alignItems: 'baseline' }}>
            <span className="t56">{num(st.matched)}</span>
            <span className="note">{tr('из {0}', num(st.total))}</span>
          </span>
          <span className="progress"><i style={{ width: `${pct}%` }} /></span>
          <p className="note">
            {st.status === 'done'
              ? tr('Дневник и оценки на месте. Режиссёры и длительность подтянутся за пару минут')
              : st.status === 'failed'
                ? tr('База фильмов не отвечает. Выбери тот же файл позже, повторов не будет')
                : tr('Не закрывай этот экран пару минут: так перенос идёт быстрее')}
          </p>
        </section>
      )}

      {st?.status === 'done' && st.lists.length > 0 && <Moved st={st} />}

      {st && st.notFound.length > 0 && (
        <>
          <Sec title={tr('Не нашли')} />
          <div className="list">
            {st.notFound.slice(0, 50).map((r) => (
              <div key={r.id}>
                <span className="grow t16">{r.title}</span>
                <span className="note">{r.year ?? ''}</span>
              </div>
            ))}
          </div>
          <p className="note">
            {tr('{0}. Их можно найти через поиск и записать вручную', films(st.notFound.length))}
          </p>
        </>
      )}

      {st && (st.status === 'done' || st.status === 'failed') && (
        <button className="btn" onClick={again}>
          {tr('Перенести ещё файл')}
        </button>
      )}
    </main>
  );
}

// Списки из файла: какие появились и кому их видно
function Moved({ st }: { st: ImportStatus }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const [open, setOpen] = useState(false);
  const here = st.lists.filter((l) => l.id);
  const fresh = here.some((l) => l.made);
  const lost = st.lists.length - here.length;
  const cut = st.lists.filter((l) => l.id && l.cut > 0);
  return (
    <>
      <Sec title={tr('Списки')} />
      {here.length > 0 && (
        <div className="list">
          {here.map((l) => <LinkRow key={l.key} icon="list" text={l.title} onClick={() => nav.push({ name: 'list', id: l.id! })} />)}
        </div>
      )}
      {fresh && !open && (
        <div className="card">
          <p className="t16">{tr('Новые списки пока видишь только ты: в файле не сказано, какие из них были закрытыми')}</p>
          <div className="btns">
            <button className="btn" disabled={busy} onClick={() => void act(() => api.openMovedLists(st.id), tr('Списки видны всем')).then((ok) => ok && setOpen(true))}>{tr('Показать всем')}</button>
          </div>
        </div>
      )}
      {cut.map((l) => <p key={l.key} className="note">{tr('«{0}»: в список помещается 500 фильмов, не вошло: {1}', l.title, num(l.cut))}</p>)}
      {lost > 0 && <p className="note">{tr('Не перенеслось списков: {0}. Они пустые, или у тебя уже 200 списков', lost)}</p>}
    </>
  );
}
