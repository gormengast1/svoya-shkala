import { useState } from 'react';
import { api, type FilmSort } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { films, rating as fmt } from '../format.ts';
import { useNav } from '../nav.tsx';
import { FilmTile } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { tr } from '../i18n.ts';

const SORTS: Partial<Record<FilmSort, string>> = { recent: tr('Сначала недавние'), rating: tr('Сначала высокие'), year: tr('Сначала новые'), title: tr('По алфавиту') };
const STEPS = Array.from({ length: 10 }, (_, i) => 5 - i / 2);

// Всё, что посмотрел: сетка постеров с сортировкой и отбором по оценке
export function Films({ rating: from, liked, again }: { rating?: number; liked?: boolean; again?: boolean }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [sort, setSort] = useState<FilmSort>(again ? 'views' : 'recent');
  const [rating, setRating] = useState(from);
  const d = usePages((offset) => api.films({ sort, rating, liked, again }, offset), [sort, rating, liked, again]);
  const sorts = Object.entries(again ? { views: tr('Чаще всего'), ...SORTS } : SORTS);

  return (
    <main className="screen">
      <h1>{liked ? tr('Нравится') : again ? tr('Пересматриваю') : from === 5 && rating === 5 ? tr('Мои пятёрки') : tr('Посмотрел')}</h1>
      <div className="chips">
        <Pick label={tr('Порядок')} value={sort} onChange={(v) => setSort(v as FilmSort)} options={sorts} />
        <Pick
          label={tr('Оценка')}
          value={rating == null ? '' : String(rating)}
          onChange={(v) => setRating(v ? Number(v) : undefined)}
          options={[['', tr('Любая оценка')], ...STEPS.map((r): [string, string] => [String(r), tr('Оценка {0}', fmt(r))])]}
        />
      </div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {d.items?.length === 0 && <Empty title={tr('Таких фильмов нет')} />}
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

function Pick({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <span className="chip">
      <span>
        {options.find(([v]) => v === value)?.[1]}
        <span style={{ transform: 'rotate(90deg)' }}><Icon name="chevron" size={16} /></span>
      </span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </span>
  );
}
