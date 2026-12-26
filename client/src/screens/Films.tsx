import { useState } from 'react';
import { api, type FilmSort } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num, plural, rating as fmt } from '../format.ts';
import { useNav } from '../nav.tsx';
import { Grid } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';

const SORTS: Record<FilmSort, string> = { recent: 'Сначала недавние', rating: 'Сначала высокие оценки', year: 'Сначала новые', title: 'По алфавиту' };
const STEPS = Array.from({ length: 10 }, (_, i) => 5 - i / 2);

// Всё, что посмотрел: сетка постеров с сортировкой и отбором по оценке
export function Films({ rating: from, liked }: { rating?: number; liked?: boolean }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [sort, setSort] = useState<FilmSort>('recent');
  const [rating, setRating] = useState(from);
  const d = usePages((offset) => api.films({ sort, rating, liked }, offset), [sort, rating, liked]);

  return (
    <main className="screen" style={{ gap: 12 }}>
      <h1>{liked ? 'Нравится' : 'Фильмы'}</h1>
      <div className="head-row">
        <Pick label="Порядок" value={sort} onChange={(v) => setSort(v as FilmSort)} options={Object.entries(SORTS)} />
        <Pick
          label="Оценка"
          value={rating == null ? '' : String(rating)}
          onChange={(v) => setRating(v ? Number(v) : undefined)}
          options={[['', 'Любая оценка'], ...STEPS.map((r): [string, string] => [String(r), `Оценка ${fmt(r)}`])]}
        />
      </div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {d.items?.length === 0 && <Empty title="Таких фильмов нет" />}
      {d.items && d.items.length > 0 && (
        <>
          <p className="note">{num(d.total)} {plural(d.total, 'фильм', 'фильма', 'фильмов')}</p>
          <Grid items={d.items} />
          {d.tail}
        </>
      )}
    </main>
  );
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <span className="pick">
      {options.find(([v]) => v === value)?.[1]}
      <span style={{ transform: 'rotate(90deg)', display: 'grid' }}><Icon name="chevron" size={18} /></span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </span>
  );
}
