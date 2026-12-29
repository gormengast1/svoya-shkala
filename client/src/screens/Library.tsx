import { FELT } from '@domain/felt.ts';
import type { Shelf } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useNav } from '../nav.tsx';
import { FELT_NAMES } from '../shelf/Felt.tsx';
import { pickBooks, SORTS, type Sort } from '../shelf/stats.ts';
import { Chips } from '../ui/Bits.tsx';
import { BookTile, Progress } from '../ui/BookBits.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';
import { useShelf } from './Books.tsx';
import { books, pages } from '../format.ts';
import { tr } from '../i18n.ts';
import { useParam, useShown } from '../place.ts';

export const SHELVES: (readonly [Shelf, string])[] = [
  ['in_progress', tr('Читаю')],
  ['want', tr('Хочу прочитать')],
  ['done', tr('Прочитал')],
  ['paused', tr('Отложил')],
  ['dropped', tr('Бросил')],
];
const SORT_NAMES: Record<Sort, string> = { new: tr('Недавние'), title: tr('По названию'), author: tr('По автору'), rating: tr('По оценке'), pages: tr('Сначала тонкие') };

const STEP = 60;
const MANY = 9; // меньше книг видно и без поиска

export function Library({ shelf }: { shelf?: Shelf }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useShelf();
  const [on, setOn] = useParam<Shelf | 'all'>('shelf', shelf ?? 'all', ['all', ...SHELVES.map(([s]) => s)]);
  const [q, setQ] = useParam<string>('q', '');
  const [felt, setFelt] = useParam<string>('felt', '', ['', ...FELT]);
  const [sort, setSort] = useParam<Sort>('sort', 'new', SORTS);
  const [n, setN] = useShown(STEP);
  const all = d.data?.items ?? [];
  const words = FELT.filter((x) => all.some((b) => b.felt?.includes(x)));
  // сколько книг на полке, считаем с тем же поиском: иначе число обещает больше, чем покажет
  const found = pickBooks(all, q, words.some((x) => x === felt) ? felt : '', sort);
  const count = (s: Shelf) => found.filter((b) => b.status === s).length;
  const shown = found.filter((b) => on === 'all' || b.status === on);
  const picky = !!q.trim() || !!felt;
  const again = <T,>(set: (v: T) => void) => (v: T) => (set(v), setN(STEP));

  return (
    <main className="screen">
      <h1>{tr('Библиотека')}</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {all.length > MANY && <input className="fld" type="search" enterKeyHint="search" autoComplete="off" maxLength={100} placeholder={tr('Название или автор')} aria-label={tr('Поиск по своим книгам')} value={q} onChange={(e) => again(setQ)(e.target.value)} />}
      {d.data && (
        <Chips
          label={tr('Полка')}
          value={on}
          options={[['all', tr('Все {0}', found.length)] as const, ...SHELVES.filter(([s]) => s === on || all.some((b) => b.status === s)).map(([s, text]) => [s, `${text} ${count(s)}`] as const)]}
          onChange={again(setOn)}
        />
      )}
      {all.length > MANY && (
        <div className="chips">
          <Pick label={tr('Порядок')} value={sort} options={SORTS.map((s) => [s, SORT_NAMES[s]])} onChange={(v) => again(setSort)(v as Sort)} on={sort !== 'new'} />
          {words.length > 0 && <Pick label={tr('Какая книга')} value={felt} options={[['', tr('Любое настроение')], ...words.map((x): [string, string] => [x, FELT_NAMES[x]])]} onChange={again(setFelt)} on={!!felt} />}
        </div>
      )}
      <span className="sr" role="status">{d.data && picky && books(shown.length)}</span>
      {d.data && shown.length === 0 && (picky ? (
        <Empty title={tr('Ничего не нашлось')}>
          <p className="note">{tr('Среди твоих книг такой нет')}</p>
          <button className="btn" onClick={() => (setQ(''), setFelt(''), setOn('all'))}>{tr('Сбросить отбор')}</button>
        </Empty>
      ) : (
        <Empty title={tr('Здесь пусто')}>
          <p className="note">{tr('Найди книгу и отметь, что с ней: читаешь, хочешь прочитать или уже прочитал')}</p>
          <button className="btn" onClick={() => nav.push({ name: 'search', kind: 'book' })}>{tr('Найти книгу')}</button>
        </Empty>
      ))}
      <div className="grid">
        {shown.slice(0, n).map((b) => (
          <BookTile key={b.id} b={b}>
            {sort === 'pages' && <span className="note">{b.pages ? pages(b.pages) : tr('Страниц не знаем')}</span>}
            {b.status === 'in_progress' || b.status === 'paused' ? <Progress b={b} /> : <Marks rating={b.rating} liked={b.liked} size={12} />}
          </BookTile>
        ))}
      </div>
      {n < shown.length && <button className="btn" onClick={() => setN(n + STEP)}>{tr('Показать ещё')}</button>}
    </main>
  );
}
