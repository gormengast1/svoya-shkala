import { useState } from 'react';
import type { Recap } from '../api/index.ts';
import { monthShort, MONTHS_NOM, num, plural, today } from '../format.ts';
import { tr } from '../i18n.ts';
import { haptic } from '../tg.ts';
import { FilmTile } from './Grid.tsx';

// Просмотры по месяцам. Нажал на месяц: под ним его фильмы. on — что выделить, остальное бледнее.
export function Months({ r, on }: { r: Recap; on: ((e: Recap['log'][number]) => boolean) | null }) {
  const [open, setOpen] = useState<number | null>(null);
  const months = MONTHS_NOM.map((_, m) => r.log.filter((e) => Number(e.date.slice(5, 7)) === m + 1));
  const max = Math.max(1, ...months.map((l) => l.length));
  const now = today().slice(0, 7);
  const views = (n: number) => `${num(n)} ${plural(n, 'просмотр', 'просмотра', 'просмотров')}`;
  return (
    <div className="mo" role="group" aria-label={tr('Просмотры по месяцам')}>
      {months.map((list, m) => {
        const n = on ? list.filter(on).length : list.length;
        const ahead = `${r.year}-${String(m + 1).padStart(2, '0')}` > now; // месяц ещё не наступил: не ноль, а пусто
        return (
          <div key={m}>
            <button type="button" className="mo-r" disabled={!list.length} aria-expanded={open === m} aria-label={`${MONTHS_NOM[m]}: ${views(n)}`} onClick={() => (haptic.select(), setOpen(open === m ? null : m))}>
              <span>{monthShort(m)}</span>
              <span className="mo-b">{list.length > 0 && <i style={{ width: `${(list.length / max) * 100}%` }}><u style={{ width: `${(n / list.length) * 100}%` }} /></i>}</span>
              <span>{ahead ? '' : n}</span>
            </button>
            {open === m && (
              <div className="rail mo-f">
                {[...new Set(list.map((e) => e.id))].map((id) => <FilmTile key={id} w={r.works[id]!} bare><></></FilmTile>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
