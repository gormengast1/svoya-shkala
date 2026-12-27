import { useState } from 'react';
import type { Shelf } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { Chips } from '../ui/Bits.tsx';
import { BookTile, Progress } from '../ui/BookBits.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { useShelf } from './Books.tsx';

export const SHELVES: (readonly [Shelf, string])[] = [
  ['in_progress', 'Читаю'],
  ['want', 'Хочу прочитать'],
  ['done', 'Прочитал'],
  ['paused', 'Отложил'],
  ['dropped', 'Бросил'],
];

const STEP = 60;

export function Library({ shelf }: { shelf?: Shelf }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useShelf();
  const [on, setOn] = useState<Shelf | 'all'>(shelf ?? 'all');
  const [n, setN] = useState(STEP);
  const all = d.data?.items ?? [];
  const count = (s: Shelf) => all.filter((b) => b.status === s).length;
  const shown = all.filter((b) => on === 'all' || b.status === on);

  return (
    <main className="screen">
      <h1>Библиотека</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {d.data && (
        <Chips
          label="Полка"
          value={on}
          options={[['all', `Все ${all.length}`] as const, ...SHELVES.filter(([s]) => s === on || count(s) > 0).map(([s, text]) => [s, `${text} ${count(s)}`] as const)]}
          onChange={(v) => (setOn(v), setN(STEP))}
        />
      )}
      {d.data && shown.length === 0 && (
        <Empty title="Здесь пусто">
          <button className="btn" onClick={() => nav.push({ name: 'search', kind: 'book' })}>Найти книгу</button>
        </Empty>
      )}
      <div className="grid">
        {shown.slice(0, n).map((b) => (
          <BookTile key={b.id} b={b}>
            {b.status === 'in_progress' || b.status === 'paused' ? <Progress b={b} /> : <Marks rating={b.rating} liked={b.liked} size={12} />}
          </BookTile>
        ))}
      </div>
      {n < shown.length && <button className="btn" onClick={() => setN(n + STEP)}>Показать ещё</button>}
    </main>
  );
}
