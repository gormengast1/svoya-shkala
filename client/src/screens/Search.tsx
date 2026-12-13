import { useEffect, useRef, useState } from 'react';
import { api, type SearchResult } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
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

  useEffect(() => {
    input.current?.focus();
  }, [logMode]);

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

  return (
    <main className="screen">
      <div className="col" style={{ gap: 16 }}>
        <h1 className="D h1">{logMode ? 'Что посмотрел?' : 'Поиск'}</h1>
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
      </div>

      {err ? <ErrorBox error={err} /> : null}
      {busy && !res ? <Skeleton rows={4} /> : null}
      {empty && <p className="t2">Ничего не нашли. Попробуй оригинальное название или год</p>}
      {!res && !busy && q.trim().length < 2 && (
        <p className="t3 sm">{api.demo ? 'В демо можно найти, например, «Сталкер», «Perfect Days» или «Анора»' : 'Ищем по нашему каталогу и TMDB'}</p>
      )}

      {res && (
        <section className="col">
          {res.local.map((w) => (
            <button key={w.id} className="list-row" onClick={() => open(w.id)}>
              <Poster title={w.title} path={w.poster} w={32} />
              <span className="col grow">
                <span className="ell">{w.title}</span>
                <span className="sm t2 num">{w.year ?? ''}</span>
              </span>
              <Icon name={logMode ? 'plus' : 'chevron'} size={20} />
            </button>
          ))}
          {res.external.map((w) => (
            <button key={w.tmdbId} className="list-row" disabled={opening != null} onClick={() => openExternal(w.tmdbId)}>
              <Poster title={w.title} path={null} w={32} />
              <span className="col grow">
                <span className="ell">{w.title}</span>
                <span className="sm t2 num">{w.year ?? ''}</span>
              </span>
              {opening === w.tmdbId ? <span className="sm t3">…</span> : <Icon name={logMode ? 'plus' : 'chevron'} size={20} />}
            </button>
          ))}
        </section>
      )}
    </main>
  );
}
