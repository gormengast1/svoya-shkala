import { useEffect, useRef, useState } from 'react';
import { api, type ImportStatus } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num, plural } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump } from '../store.ts';
import { haptic, openLink } from '../tg.ts';
import { ErrorBox } from '../ui/States.tsx';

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
    main: !id ? { text: busy ? 'Загружаем…' : 'Выбрать ZIP', onClick: () => file.current?.click(), progress: busy } : null,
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
        if (alive) setErr(e);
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
      <h1 className="D h1">Импорт из Letterboxd</h1>

      {!id && (
        <ol className="col" style={{ gap: 12, paddingLeft: 20, margin: 0 }}>
          <li>
            Открой на Letterboxd настройки → Data и нажми «Export your data»
            <br />
            <button className="btn" style={{ marginTop: 8 }} onClick={() => openLink('https://letterboxd.com/settings/data/')}>
              Открыть Letterboxd
            </button>
          </li>
          <li>Скачай ZIP-файл на телефон</li>
          <li>Нажми «Выбрать ZIP» внизу. Распаковывать не нужно</li>
        </ol>
      )}
      {!id && <p className="sm t3">Перенесём дневник, оценки, пересмотры, рецензии и «Хочу». Повторный импорт не создаёт дублей</p>}

      <input
        ref={file}
        type="file"
        accept=".zip,application/zip"
        className="sr"
        aria-label="ZIP из Letterboxd"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
          e.target.value = '';
        }}
      />

      {err ? <ErrorBox error={err} /> : null}

      {st && (
        <section className="card" aria-live="polite">
          <h2 className="lb">
            {st.status === 'done' ? 'Готово' : st.status === 'failed' ? 'Не получилось' : 'Переносим'}
          </h2>
          <span className="D num" style={{ fontSize: 36, lineHeight: '36px' }}>
            {num(st.matched)} <span className="t3" style={{ fontSize: 20 }}>из {num(st.total)}</span>
          </span>
          <div style={{ height: 12, borderRadius: 6, background: 'var(--raised)', border: '1.5px solid var(--ink)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--lime)', transition: 'width .4s' }} />
          </div>
          <p className="sm t2">
            {st.status === 'done'
              ? 'Дневник и шкала обновлены. Бот тоже напишет итог'
              : st.status === 'failed'
                ? 'Попробуй ещё раз или пришли ZIP в бот'
                : 'Можно закрыть приложение — бот напишет, когда закончим'}
          </p>
        </section>
      )}

      {st && st.notFound.length > 0 && (
        <section className="col">
          <div className="between">
            <h2 className="lb">Не нашли</h2>
            <span className="sm t3 num">
              {st.notFound.length} {plural(st.notFound.length, 'фильм', 'фильма', 'фильмов')}
            </span>
          </div>
          {st.notFound.slice(0, 50).map((r) => (
            <div key={r.id} className="list-row short">
              <span className="grow ell">{r.title}</span>
              <span className="sm t3 num">{r.year ?? ''}</span>
            </div>
          ))}
          <p className="sm t3" style={{ marginTop: 8 }}>Их можно найти через поиск и записать вручную</p>
        </section>
      )}

      {st && (st.status === 'done' || st.status === 'failed') && (
        <button className="btn" onClick={again}>
          Импортировать ещё файл
        </button>
      )}
    </main>
  );
}
