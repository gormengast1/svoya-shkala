import { api, type TimedFilm } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { films, genre as genreName, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Chip } from '../ui/Bits.tsx';
import { Grid } from '../ui/Grid.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';

const LENGTHS = [['all', tr('Все')], ['100', tr('До 1 ч 40 мин')], ['120', tr('До 2 часов')], ['long', tr('Дольше 2 часов')]] as const;
type Length = (typeof LENGTHS)[number][0];
const fits = (w: TimedFilm, l: Length) => l === 'all' || (w.runtime != null && (l === 'long' ? w.runtime > 120 : w.runtime <= Number(l)));

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Want({ short = false }: { short?: boolean }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [length, setLength] = useParam<Length>('length', short ? '100' : 'all', LENGTHS.map(([v]) => v));
  const d = useLoad(() => api.want(), [], 'want');
  const [genre, setGenre] = useParam<string>('genre', '');
  const [, setN] = useParam('n', '60'); // новый отбор — снова с начала
  const all = d.data?.items;
  const items = all?.filter((w) => fits(w, length) && (!genre || w.genres?.includes(genre)));
  // жанры самого списка, частые сверху: пустых вариантов в выборе нет
  const count = new Map<string, number>();
  for (const g of (all ?? []).flatMap((w) => w.genres ?? [])) count.set(g, (count.get(g) ?? 0) + 1);
  const genres = [...count].sort((a, b) => b[1] - a[1]).map(([g, n]): [string, string] => [g, `${upper(genreName(g))}, ${n}`]);
  const chance = (blind: boolean) => () => nav.push({ name: 'chance', films: items!, blind });
  const none = length === 'all' && !genre;
  return (
    <main className="screen">
      <h1>{tr('Хочу посмотреть')}</h1>
      <div className="chips" role="group" aria-label={tr('Отбор')}>
        {genres.length > 1 && <Pick label={tr('Жанр')} value={genre} onChange={(g) => (setN('60'), setGenre(g))} options={[['', tr('Любой жанр')], ...genres]} />}
        {LENGTHS.map(([v, text]) => <Chip key={v} on={v === length} onClick={() => (setN('60'), setLength(v))}>{text}</Chip>)}
      </div>
      {all && all.length > 0 && (
        <div className="btns">
          <button className="btn" disabled={!items!.length} onClick={chance(false)}>{tr('Случайный')}</button>
          <button className="btn" disabled={!items!.length} onClick={chance(true)}>{tr('Вслепую')}</button>
          <button className="btn" onClick={() => nav.push({ name: 'pair' })}>{tr('Вдвоём')}</button>
        </div>
      )}
      {!items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {items?.length === 0 && (
        <Empty title={none ? tr('Пока пусто') : tr('Таких фильмов нет')}>
          {none && <><p className="note">{tr('Открой фильм и нажми «Хочу посмотреть»')}</p><button className="btn" onClick={() => nav.push({ name: 'search', kind: 'film' })}>{tr('Найти фильм')}</button></>}
          {!none && <button className="btn" onClick={() => (setLength('all'), setGenre(''))}>{tr('Сбросить отбор')}</button>}
        </Empty>
      )}
      {items && items.length > 0 && (
        <>
          <p className="note">{films(items.length)}</p>
          <Grid key={`${length}${genre}`} items={items} note={(w) => <span className="note">{w.runtime ? span(w.runtime) : w.year}</span>} />
        </>
      )}
    </main>
  );
}
