import { useEffect, useRef, useState } from 'react';
import { api, type SearchResult, type TmdbLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';

// Поиск фильма. В режиме записи («+») выбор сразу открывает лист «Записать».
export function Search({ logMode }: { logMode: boolean }) {
  const nav = useNav();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<SearchResult | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useChrome({ back: logMode ? nav.pop : null });

  // «+» — сразу к вводу; на вкладке клавиатура не закрывает подборку
  useEffect(() => {
    if (logMode) input.current?.focus();
  }, [logMode]);
  const start = useLoad(async () => {
    const [popular, want] = await Promise.all([api.popular().catch(() => ({ items: [] })), api.want()]);
    return { popular: popular.items.slice(0, 12), want: want.items.slice(0, 24) };
  }, []);

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setRes(null);
      return;
    }
    let alive = true;
    setBusy(true);
    const t = setTimeout(() => {
      api.search(s).then(
        (r) => alive && (setRes(r), setErr(null), setBusy(false)),
        (e) => alive && (setErr(e), setBusy(false)),
      );
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const open = (id: string) => (logMode ? nav.log(id) : nav.push({ name: 'film', id }));

  async function openExternal(tmdbId: number) {
    setOpening(tmdbId);
    try {
      const { id } = await api.addTmdb(tmdbId);
      open(id);
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Не получилось открыть фильм' });
    } finally {
      setOpening(null);
    }
  }

  const empty = res && res.local.length === 0 && res.external.length === 0;

  const right = <Icon name={logMode ? 'plus' : 'chevron'} size={20} />;
  const external = (w: TmdbLite) => (
    <button key={w.tmdbId} className="found" disabled={opening != null} aria-busy={opening === w.tmdbId} onClick={() => openExternal(w.tmdbId)}>
      <Poster title={w.title} path={w.poster} w={52} />
      <span className="col">
        <b>{w.title}</b>
        <span className="note">{w.year}</span>
      </span>
      {right}
    </button>
  );

  return (
    <main className="screen" style={{ gap: 16 }}>
      <h1 className={logMode ? undefined : 'sr'}>{logMode ? 'Что посмотрел?' : 'Поиск'}</h1>
      <label className="input">
        <Icon name="search" size={20} />
        <input
          ref={input}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Название фильма"
          aria-label="Название фильма"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>

      {err ? <ErrorBox error={err} /> : null}
      {busy && !res ? <Skeleton rows={6} /> : null}
      {empty && <p className="center">Ничего не нашли. Попробуй оригинальное название</p>}
      {res && (
        <section className="col">
          {res.local.map((w) => (
            <button key={w.id} className="found" onClick={() => open(w.id)}>
              <Poster title={w.title} path={w.poster} w={52} />
              <span className="col">
                <b>{w.title}</b>
                <span className="note">{[w.year, w.directors?.join(', ')].filter(Boolean).join(', ')}</span>
              </span>
              {right}
            </button>
          ))}
          {res.external.map(external)}
        </section>
      )}

      {/* пока ничего не введено: что обычно ищут */}
      {!res && !busy && start.data && (
        <section className="section">
          {start.data.popular.length > 0 ? (
            <>
              <h2>Популярно на неделе</h2>
              <div className="col">{start.data.popular.map(external)}</div>
            </>
          ) : start.data.want.length > 0 ? (
            <>
              <h2>Из твоего «Хочу»</h2>
              <div className="grid">
                {start.data.want.map((w) => (
                  <button key={w.id} aria-label={w.title} onClick={() => open(w.id)}>
                    <Poster title={w.title} path={w.poster} />
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </section>
      )}
    </main>
  );
}
