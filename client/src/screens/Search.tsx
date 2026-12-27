import { useEffect, useRef, useState } from 'react';
import { api, type SearchResult, type TmdbLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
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
    return { popular: popular.items.slice(0, 12), want: want.items.slice(0, 12) };
  }, [], 'search');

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

  const row = (key: string | number, w: { title: string; year: number | null; poster: string | null; directors?: string[] | null }, onClick: () => void, off = false) => (
    <button key={key} disabled={off} onClick={onClick}>
      <Poster title={w.title} path={w.poster} w={40} />
      <span className="grow">
        <b className="t16" style={{ display: 'block' }}>{w.title}</b>
        <span className="note">{[w.directors?.join(', '), w.year].filter(Boolean).join(', ')}</span>
      </span>
      <Icon name={logMode ? 'plus' : 'chevron'} size={16} />
    </button>
  );
  const external = (w: TmdbLite) => row(w.tmdbId, w, () => void openExternal(w.tmdbId), opening != null);

  return (
    <main className="screen">
      <h1>{logMode ? 'Что посмотрел?' : 'Поиск'}</h1>
      <input
        ref={input}
        className="fld"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder="Название фильма"
        aria-label="Название фильма"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {err ? <ErrorBox error={err} /> : null}
      {busy && !res ? <Skeleton rows={6} /> : null}
      {empty && (
        <Empty title="Ничего не нашлось">
          <p className="note">Проверь название или напиши его в оригинале</p>
        </Empty>
      )}
      {res && !empty && (
        <div className="list" aria-busy={opening != null}>
          {res.local.map((w) => row(w.id, w, () => open(w.id)))}
          {res.external.map(external)}
        </div>
      )}

      {/* пока ничего не введено: что обычно ищут */}
      {!res && !busy && start.data && (
        <>
          {logMode && start.data.want.length > 0 && (
            <>
              <Sec title="Из «Хочу посмотреть»" />
              <div className="list">{start.data.want.map((w) => row(w.id, w, () => open(w.id)))}</div>
            </>
          )}
          {!logMode && start.data.popular.length > 0 ? (
            <>
              <Sec title="Популярно на неделе" />
              <div className="list">{start.data.popular.map(external)}</div>
            </>
          ) : !logMode && start.data.want.length > 0 ? (
            <>
              <Sec title="Из «Хочу посмотреть»" />
              <div className="list">{start.data.want.map((w) => row(w.id, w, () => open(w.id)))}</div>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
