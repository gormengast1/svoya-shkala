import type { WorkLite } from '../api/index.ts';
import { useNav } from '../nav.tsx';
import { Marks } from './Marks.tsx';
import { Poster } from './Poster.tsx';

export type Tile = WorkLite & { rating?: number | null; liked?: boolean };

// Сетка в четыре постера, под постером оценка
export function Grid({ items }: { items: Tile[] }) {
  return (
    <div className="grid">
      {items.map((w) => <TileButton key={w.id} w={w} />)}
    </div>
  );
}

export function Rail({ items }: { items: Tile[] }) {
  return (
    <div className="rail">
      {items.map((w) => <TileButton key={w.id} w={w} />)}
    </div>
  );
}

function TileButton({ w }: { w: Tile }) {
  const nav = useNav();
  return (
    <button type="button" aria-label={[w.title, w.year].filter(Boolean).join(', ')} onClick={() => nav.push({ name: 'film', id: w.id })}>
      <Poster title={w.title} path={w.poster} />
      <Marks rating={w.rating ?? null} liked={w.liked} size={9} />
    </button>
  );
}
