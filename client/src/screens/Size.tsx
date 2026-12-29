import { useState } from 'react';
import { minutesLeft } from '@domain/books.ts';
import { sizeOf } from '@domain/bookSize.ts';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { books, pages, span } from '../format.ts';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { ANY, SIZE_NAMES } from '../shelf/Next.tsx';
import { haptic } from '../tg.ts';
import { Chips, Sec } from '../ui/Bits.tsx';
import { BookTile } from '../ui/BookBits.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useShelf } from './Books.tsx';

const GRID = 60;

// Случайная книга из «Хочу прочитать», любая или нужного объёма
export function Size({ size }: { size: number }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useShelf();
  const { busy, act } = useAct();
  const [on, setOn] = useParam('size', String(size), [...SIZE_NAMES, ''].map((_, i) => String(i)));
  const [start] = useState(Math.random);
  const [step, setStep] = useState(0);
  const want = d.data?.items.filter((b) => b.status === 'want') ?? [];
  const list = want.filter((b) => Number(on) === ANY || sizeOf(b.pages) === Number(on));
  const at = (Math.floor(start * list.length) + step) % list.length;
  const first = list[at];
  const rest = list.filter((b) => b !== first);
  const unknown = Number(on) === ANY ? 0 : want.filter((b) => !b.pages).length;
  return (
    <main className="screen">
      <div className="row" style={{ alignItems: 'baseline' }}>
        <h1 className="grow">{tr('Что почитать?')}</h1>
        <span className="m" aria-live="polite">{d.data && first && books(list.length)}</span>
      </div>
      <Chips label={tr('Сколько страниц')} value={on} options={[[String(ANY), tr('Любая')] as const, ...SIZE_NAMES.map((x, i) => [String(i), x] as const)]} onChange={(v) => (setOn(v), setStep(0))} />
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {d.data && !first && <div className="card"><h2>{tr('Таких книг нет')}</h2><p className="note">{tr('Выбери другой объём или добавь книги в «Хочу прочитать»')}</p></div>}
      {first && (
        <div className="card" aria-live="polite">
          <button className="top" onClick={() => nav.push({ name: 'book', id: first.id })}>
            <Poster title={first.title} path={first.poster} author={first.directors?.join(', ') ?? ''} big w={132} />
            <span className="col grow" style={{ gap: 8 }}>
              <span className="serif t20">{first.title}</span>
              <span className="note">{first.directors?.join(', ')}</span>
              {first.pages && <span className="note">{pages(first.pages)}{' '}{tr('· около {0}', span(minutesLeft(0, first.pages, d.data?.speed)))}</span>}
            </span>
          </button>
          <div className="btns">
            <button className="btn btn-main" disabled={busy} onClick={() => void act(() => api.setBook(first.id, { status: 'in_progress' }), tr('Теперь ты читаешь эту книгу'), () => api.setBook(first.id, { status: 'want' })).then((ok) => ok && nav.push({ name: 'book', id: first.id }))}>{tr('Начать читать')}</button>
            {rest.length > 0 && <button className="btn" onClick={() => (haptic.select(), setStep(step + 1))}>{tr('Другая')}</button>}
          </div>
        </div>
      )}
      {rest.length > 0 && (
        <>
          <Sec title={tr('Ещё такие')} />
          <div className="grid">{rest.slice(0, GRID).map((b) => <BookTile key={b.id} b={b}>{b.pages && <span className="note">{pages(b.pages)}</span>}</BookTile>)}</div>
        </>
      )}
      {unknown > 0 && <p className="note">{tr('Без числа страниц: {0}. Укажи его на карточке книги, и она попадёт в подбор', books(unknown))}</p>}
    </main>
  );
}
