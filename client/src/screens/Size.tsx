import { minutesLeft } from '@domain/books.ts';
import { SIZES, sizeOf } from '@domain/bookSize.ts';
import { api, type MyBook } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { books, pages, span } from '../format.ts';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { Chips, Sec } from '../ui/Bits.tsx';
import { BookTile } from '../ui/BookBits.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useShelf } from './Books.tsx';

const NAMES = ['< 150', '150–350', '350–500', '500+'];

// На вкладке: сколько книг каждого объёма ждёт в «Хочу прочитать»
export function SizeCard({ want }: { want: MyBook[] }) {
  const nav = useNav();
  const n = SIZES.map((_, i) => want.filter((b) => sizeOf(b.pages) === i).length);
  if (!n.some(Boolean)) return null;
  return (
    <div className="card">
      <div className="col"><h2>{tr('Какой объём потянешь?')}</h2><span className="note">{tr('Страниц в книгах из «Хочу прочитать»')}</span></div>
      <div className="sizes">
        {NAMES.map((name, i) => (
          <button key={i} disabled={!n[i]} aria-label={`${name}: ${books(n[i]!)}`} onClick={() => nav.push({ name: 'size', size: i })}>
            <b className="serif t20">{n[i]}</b><span className="note">{name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Size({ size }: { size: number }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useShelf();
  const { busy, act } = useAct();
  const [on, setOn] = useParam('size', String(size), NAMES.map((_, i) => String(i)));
  const want = d.data?.items.filter((b) => b.status === 'want') ?? [];
  const [first, ...rest] = want.filter((b) => sizeOf(b.pages) === Number(on));
  const unknown = want.filter((b) => !b.pages).length;
  return (
    <main className="screen">
      <div className="row" style={{ alignItems: 'baseline' }}>
        <h1 className="grow">{tr('Книга по объёму')}</h1>
        <span className="m" aria-live="polite">{d.data && first && books(rest.length + 1)}</span>
      </div>
      <Chips label={tr('Сколько страниц')} value={on} options={NAMES.map((x, i) => [String(i), x] as const)} onChange={setOn} />
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {d.data && !first && <div className="card"><h2>{tr('Таких книг нет')}</h2><p className="note">{tr('Выбери другой объём или добавь книги в «Хочу прочитать»')}</p></div>}
      {first && (
        <div className="card">
          <button className="top" onClick={() => nav.push({ name: 'book', id: first.id })}>
            <Poster title={first.title} path={first.poster} author={first.directors?.join(', ') ?? ''} big w={96} />
            <span className="col grow" style={{ gap: 8 }}>
              <span className="serif t20">{first.title}</span>
              <span className="note">{first.directors?.join(', ')}</span>
              <span className="note">{pages(first.pages!)}{' '}{tr('· около {0}', span(minutesLeft(0, first.pages!)))}</span>
            </span>
          </button>
          <button className="btn btn-main" disabled={busy} onClick={() => void act(() => api.setBook(first.id, { status: 'in_progress' }), tr('Теперь ты читаешь эту книгу')).then((ok) => ok && nav.push({ name: 'book', id: first.id }))}>{tr('Начать читать')}</button>
        </div>
      )}
      {rest.length > 0 && (
        <>
          <Sec title={tr('Ещё такие')} />
          <div className="grid">{rest.map((b) => <BookTile key={b.id} b={b}><span className="note">{pages(b.pages!)}</span></BookTile>)}</div>
        </>
      )}
      {unknown > 0 && <p className="note">{tr('Без числа страниц: {0}. Укажи его на карточке книги, и она попадёт в подбор', books(unknown))}</p>}
    </main>
  );
}
