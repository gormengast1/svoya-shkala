import type { MyBook } from '../api/index.ts';
import { books, dec, longDate, num, pages, plural } from '../format.ts';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';
import { Turn } from '../ui/Bits.tsx';
import { Lying } from './Spine.tsx';
import { byYear } from './spine.ts';

// Прочитанное за год стопкой: чем толще книга, тем толще корешок
export function YearPile({ all }: { all: MyBook[] }) {
  const [picked, setPicked] = useParam<string>('pile', ''); // с карточки книги возвращаемся к тому же году; '-' — без даты
  const years = byYear(all);
  const keys = [...years.keys()];
  if (!keys.length) return null;
  const chosen = picked === '-' ? '' : picked || null;
  const i = chosen != null && years.has(chosen) ? keys.indexOf(chosen) : keys.length - 1;
  const year = keys[i]!;
  const list = years.get(year)!;
  const total = list.reduce((n, b) => n + (b.pages ?? 0), 0);
  const go = (d: number) => setPicked(keys[i + d]! || '-');
  const day = (b: MyBook) => b.dones?.findLast((d) => d.startsWith(year));
  const note = (b: MyBook) => [year && longDate(day(b)!), b.rating && tr('оценка {0}', dec(b.rating))].filter(Boolean).join(' · ');
  return (
    <>
      <Turn ruled title={year || tr('Без даты')} onPrev={i > 0 ? () => go(-1) : null} onNext={i < keys.length - 1 ? () => go(1) : null} prev={tr('Предыдущий год')} next={tr('Следующий год')} />
      {list.length > 10 && <div className="row note"><span className="grow">{books(list.length)}</span>{total > 0 && pages(total)}</div>}
      <Lying
        key={year}
        books={list}
        note={note}
        side={
          <div className="lie-n">
            <span className="t56">{num(list.length)}</span>
            <span className="note">{plural(list.length, 'книга', 'книги', 'книг')}</span>
            {total > 0 && <span className="note">{pages(total)}</span>}
          </div>
        }
      />
    </>
  );
}
