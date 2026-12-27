import { useState } from 'react';
import { api, type TimedFilm } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { films, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Chips } from '../ui/Bits.tsx';
import { Grid } from '../ui/Grid.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';

const LENGTHS = [['all', tr('Все')], ['100', tr('До 1 ч 40 мин')], ['120', tr('До 2 часов')], ['long', tr('Дольше 2 часов')]] as const;
type Length = (typeof LENGTHS)[number][0];
const fits = (w: TimedFilm, l: Length) => l === 'all' || (w.runtime != null && (l === 'long' ? w.runtime > 120 : w.runtime <= Number(l)));

export function Want({ short = false }: { short?: boolean }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [length, setLength] = useState<Length>(short ? '100' : 'all');
  const d = useLoad(() => api.want(), [], 'want');
  const items = d.data?.items.filter((w) => fits(w, length));
  return (
    <main className="screen">
      <h1>{tr('Хочу посмотреть')}</h1>
      <Chips label={tr('Длительность')} value={length} options={LENGTHS} onChange={setLength} />
      {!items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {items?.length === 0 && (
        <Empty title={length === 'all' ? tr('Пока пусто') : tr('Таких фильмов нет')}>
          {length === 'all' && <p className="note">{tr('Открой фильм и нажми «Хочу посмотреть»')}</p>}
        </Empty>
      )}
      {items && items.length > 0 && (
        <>
          <p className="note">{films(items.length)}</p>
          <Grid key={length} items={items} note={(w) => <span className="note">{w.runtime ? span(w.runtime) : w.year}</span>} />
        </>
      )}
    </main>
  );
}
