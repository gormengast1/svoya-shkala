import { api, type FilmSort } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, films, rating as fmt } from '../format.ts';
import { useNav } from '../nav.tsx';
import { FilmTile } from '../ui/Grid.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';

const SORTS: Partial<Record<FilmSort, string>> = { recent: tr('Сначала недавние'), rating: tr('Сначала высокие'), year: tr('Сначала новые'), title: tr('По алфавиту') };
const STEPS = Array.from({ length: 10 }, (_, i) => 5 - i / 2);

// Всё, что посмотрел: сетка постеров с сортировкой и отбором по оценке
export function Films({ rating: from, liked, again, country: code }: { rating?: number; liked?: boolean; again?: boolean; country?: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [sort, setSort] = useParam<FilmSort>('sort', again ? 'views' : 'recent', ['views', ...Object.keys(SORTS)]);
  const [rated, setRated] = useParam('rating', from == null ? '' : String(from), ['', ...STEPS.map(String)]);
  const rating = rated ? Number(rated) : undefined;
  const d = usePages((offset) => api.films({ sort, rating, liked, again, country: code }, offset), [sort, rating, liked, again, code]);
  const fives = from === 5; // название уже говорит об оценке, выбирать её здесь нечего
  const sorts = Object.entries(again ? { views: tr('Чаще всего'), ...SORTS } : SORTS);

  return (
    <main className="screen">
      <h1>{code ? country(code) : liked ? tr('Нравится') : again ? tr('Пересматриваю') : fives ? tr('Пятёрки') : tr('Посмотрел')}</h1>
      <div className="chips">
        <Pick label={tr('Порядок')} value={sort} onChange={(v) => setSort(v as FilmSort)} options={sorts} />
        {!fives && <Pick
          label={tr('Оценка')}
          value={rated}
          onChange={(v) => setRated(v)}
          options={[['', tr('Любая оценка')], ...STEPS.map((r): [string, string] => [String(r), tr('Оценка {0}', fmt(r))])]}
        />}
      </div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {d.items?.length === 0 && <Empty title={rated || liked || again || code ? tr('Таких фильмов нет') : tr('Пока пусто')}>
        <p className="note">{liked ? tr('Здесь будут фильмы с отметкой «Нравится»: она на карточке, рядом с оценкой') : again ? tr('Здесь будут фильмы, которые ты смотрел два раза и больше') : rated ? tr('Поставь фильму такую оценку, и он появится здесь') : tr('Здесь будут все фильмы, которые ты посмотрел')}</p>
        <button className="btn" onClick={() => nav.push({ name: 'search', kind: 'film' })}>{tr('Найти фильм')}</button>
      </Empty>}
      {d.items && d.items.length > 0 && (
        <>
          <p className="note">{films(d.total)}</p>
          <div className="grid">{d.items.map((w) => <FilmTile key={w.id} w={w} />)}</div>
          {d.tail}
        </>
      )}
    </main>
  );
}
