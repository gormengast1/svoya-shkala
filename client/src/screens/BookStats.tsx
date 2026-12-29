import { useChrome } from '../chrome.tsx';
import { books, MONTHS_NOM, monthShort, num, pages, plural } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useParam } from '../place.ts';
import { FELT_NAMES } from '../shelf/Felt.tsx';
import { SIZE_NAMES } from '../shelf/Next.tsx';
import { statsOf, yearsOf } from '../shelf/stats.ts';
import { Bars, Columns } from '../ui/Bars.tsx';
import { Chips, Sec } from '../ui/Bits.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { useShelf } from './Books.tsx';

const TOLD = 3; // по одной книге о вкусе не судим

// Строка с тонкой полосой: слово, объём
function Share({ text, n, max }: { text: string; n: number; max: number }) {
  return (
    <div className="share">
      <span className="t16">{text}</span>
      <span className="m">{num(n)}</span>
      <span className="pb" aria-hidden="true"><i style={{ width: `${(n / max) * 100}%` }} /></span>
    </div>
  );
}

// Статистика чтения: сколько, какие и как быстро
export function BookStats() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useShelf();
  const all = d.data?.items ?? [];
  const years = yearsOf(all);
  const [picked, setPicked] = useParam<string>('year', 'all');
  const year = years.includes(picked) ? picked : '';
  const s = statsOf(all, year);
  const rated = s.ratings.reduce((a, b) => a + b, 0);
  const top = s.felt[0]?.[1] ?? 1;
  const speed = d.data?.speed;
  return (
    <main className="screen">
      <h1>{tr('Статистика')}</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />)}
      {d.data && !s.books && <Empty title={tr('Пока считать нечего')}><p className="note">{tr('Отметь первую книгу прочитанной, и здесь появятся числа')}</p></Empty>}
      {s.books > 0 && (
        <>
          {years.length > 0 && <Chips label={tr('Год')} value={year || 'all'} options={[['all', tr('За всё время')] as const, ...years.map((y) => [y, y] as const)]} onChange={setPicked} />}
          <div className="col">
            <p className="row" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}><span className="t56">{num(s.books)}</span><span className="t16">{plural(s.books, 'книга', 'книги', 'книг')}{s.pages > 0 && `, ${pages(s.pages)}`}</span></p>
            {s.unknown > 0 && s.pages > 0 && <span className="note">{tr('Без числа страниц: {0}', books(s.unknown))}</span>}
          </div>
          {s.bars.length > 1 && (
            <>
              <Sec title={year ? tr('По месяцам') : tr('По годам')} />
              <Columns values={s.bars.map((b) => b.n)} labels={s.bars.map((b) => (year ? monthShort(Number(b.key)).slice(0, 1).toUpperCase() : b.key))} say={(i) => (year ? MONTHS_NOM[i]! : s.bars[i]!.key)} height={88} />
            </>
          )}
          {(speed || s.days) && (
            <>
              <Sec title={tr('Как читаешь')} />
              {speed && <p className="t16">{tr('Около {0} в час, судя по секундомеру', pages(Math.round(60 / speed)))}</p>}
              {s.days && <p className="t16">{tr('От первой отметки до конца книги обычно {0}', `${num(s.days)} ${plural(s.days, 'день', 'дня', 'дней')}`)}</p>}
            </>
          )}
          {rated > 0 && (<><Sec title={tr('Оценки')} /><Bars counts={s.ratings} say={tr('Оценки книг')} /></>)}
          {s.told >= TOLD && (
            <>
              <Sec title={tr('Какими были книги')} />
              <div className="shares">{s.felt.map(([x, n]) => <Share key={x} text={FELT_NAMES[x]} n={n} max={top} />)}</div>
            </>
          )}
          {s.pages > 0 && (
            <>
              <Sec title={tr('Книги по объёму')} />
              <div className="shares">{SIZE_NAMES.map((name, i) => s.sizes[i]! > 0 && <Share key={name} text={name} n={s.sizes[i]!} max={Math.max(...s.sizes)} />)}</div>
            </>
          )}
          {s.authors.length > 0 && (
            <>
              <Sec title={tr('Кого читаешь чаще')} />
              <div className="list">{s.authors.map(([a, n]) => <button key={a} onClick={() => nav.push({ name: 'author', who: a })}><span className="grow t16">{a}</span><span className="note">{books(n)}</span></button>)}</div>
            </>
          )}
        </>
      )}
    </main>
  );
}
