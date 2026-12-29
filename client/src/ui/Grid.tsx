import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import type { WorkLite } from '../api/index.ts';
import { useNav } from '../nav.tsx';
import { useShown } from '../place.ts';
import { Marks } from './Marks.tsx';
import { Poster } from './Poster.tsx';
import { titleLang } from '../i18n.ts';

export type Tile = WorkLite & { rating?: number | null; liked?: boolean };

export function FilmTile({ w, bare = false, children }: { w: Tile; bare?: boolean; children?: ReactNode }) {
  const nav = useNav();
  return (
    <button type="button" className="tile" aria-label={bare ? w.title : undefined} onClick={() => nav.push({ name: 'film', id: w.id })}>
      <Poster title={w.title} path={w.poster} big />
      {!bare && <b lang={titleLang}>{w.title}</b>}
      {children ?? <Marks rating={w.rating ?? null} liked={w.liked} size={12} />}
    </button>
  );
}

export function Rail<T extends Tile>({ items, note }: { items: T[]; note?: (w: T) => ReactNode }) {
  return <div className="rail">{items.map((w) => <FilmTile key={w.id} w={w}>{note?.(w)}</FilmTile>)}</div>;
}

// Длинный список, который уже в телефоне: рисуем по мере прокрутки
export function Grid<T extends Tile>({ items, note, step = 60 }: { items: T[]; note?: (w: T) => ReactNode; step?: number }) {
  const [n, setN] = useShown(step);
  const more = useRef(() => {});
  more.current = () => setN(n + step);
  const watch = useRef<IntersectionObserver | null>(null);
  const end = useCallback((el: HTMLElement | null) => {
    watch.current?.disconnect();
    if (!el) return;
    watch.current = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && more.current(), { root: el.closest('.screen'), rootMargin: '800px' });
    watch.current.observe(el);
  }, []);
  useEffect(() => () => watch.current?.disconnect(), []);
  return (
    <div className="grid">
      {items.slice(0, n).map((w) => <FilmTile key={w.id} w={w}>{note?.(w)}</FilmTile>)}
      {/* новый key на каждый шаг: иначе наблюдатель молчит, если метка так и осталась на экране */}
      {n < items.length && <span key={n} ref={end} />}
    </div>
  );
}
