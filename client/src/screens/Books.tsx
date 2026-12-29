import { useEffect, useRef, useState } from 'react';
import { api, type MyBook } from '../api/index.ts';
import { books } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { LinkRow, SearchHead } from '../ui/Bits.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';
import { ListForm, ListRow } from '../lists/bits.tsx';
import { FeltAsk } from '../shelf/Felt.tsx';
import { Head } from '../shelf/Head.tsx';
import { Next } from '../shelf/Next.tsx';
import { BookMonth } from '../shelf/BookMonth.tsx';
import { QuoteCard } from '../shelf/QuoteCard.tsx';
import { Reading } from '../shelf/Reading.tsx';
import { YearPile } from '../shelf/YearPile.tsx';
import { GoalCard, GoalSheet } from './Goal.tsx';
import { ReadFile } from '../reader/ReadFile.tsx';
import { HotRail } from '../now/Hot.tsx';
import { NoteSheet } from './NoteSheet.tsx';

export const useShelf = () => useLoad(() => api.books(), [], 'books');

// Вкладка «Книги»: что читаешь сейчас, что дальше и что прочитал.
export function Books() {
  const nav = useNav();
  const d = useShelf();
  const shelves = useLoad(() => (api.demo ? Promise.resolve({ items: [] }) : api.lists.mine()), [], 'lists');
  const [open, setOpen] = useState<'goal' | 'shelf' | null>(null);
  const [quoting, setQuoting] = useState<MyBook | null>(null);
  const close = () => setOpen(null);
  // Цвета корешков сервер считает после ответа: заглядываем, пока их число тает
  const left = useRef(Infinity);
  const painting = d.data?.painting ?? 0;
  useEffect(() => {
    if (!painting || d.loading || painting >= left.current) return;
    left.current = painting;
    const t = window.setTimeout(d.reload, 2500);
    return () => window.clearTimeout(t);
  }, [painting, d.loading, d.reload]);
  if (!d.data) {
    return (
      <main className="screen">
        <h1 className="sr">{tr('Книги')}</h1>
        {d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />}
      </main>
    );
  }
  const all = d.data.items;
  const on = (s: MyBook['status']) => all.filter((b) => b.status === s);
  const now = on('in_progress');
  const want = on('want');
  const begin = () => nav.push({ name: 'search', kind: 'book', into: 'in_progress' });
  const own = shelves.data?.items.filter((l) => l.shelf) ?? [];

  return (
    <>
    <main className="screen">
      <SearchHead title={tr('Книги')} kind="book" />
      {!api.demo && d.data.goal && <GoalCard g={d.data.goal} onEdit={() => setOpen('goal')} />}
      <Head title={tr('Читаю сейчас')} n={now.length} add={tr('Выбрать, что читаешь')} onAdd={now.length ? begin : undefined} />
      {now.length > 0 && <Reading books={now} speed={d.data.speed ?? null} onNote={setQuoting} />}
      {!now.length && (
        <>
          <p className="note">{want.length ? tr('Возьми книгу с полки ниже или найди другую') : tr('Отмечай страницы и время: видно, сколько осталось и когда дочитаешь')}</p>
          <button className={`btn${want.length ? '' : ' btn-main'}`} onClick={begin}>{tr('Выбрать книгу')}</button>
        </>
      )}
      <ReadFile all={all} />
      <FeltAsk all={all} />
      {all.length > 0 && <Next want={want} />}
      {!api.demo && <HotRail />}
      {!!d.data.notes && <QuoteCard total={d.data.notes} all={all} onNote={setQuoting} />}
      <YearPile all={all} />
      {!api.demo && !d.data.goal && <GoalCard g={null} onEdit={() => setOpen('goal')} />}
      <BookMonth all={all} />
      {!api.demo && all.length > 0 && (
        <>
          <Head title={tr('Свои полки')} n={own.length} add={tr('Новая полка')} onAdd={() => setOpen('shelf')} />
          {own.length > 0 ? <div className="list">{own.map((l) => <ListRow key={l.id} l={l} />)}</div> : <p className="note">{tr('Например, «О кино», «На бумаге» или «Перечитать»')}</p>}
        </>
      )}
      {all.length > 0 && (
        <div className="list">
          <LinkRow icon="book" text={tr('Вся библиотека')} note={books(all.length)} onClick={() => nav.push({ name: 'library' })} />
          {all.some((b) => b.status === 'done') && <LinkRow icon="chart" text={tr('Статистика')} note={tr('Сколько, какие книги и как быстро')} onClick={() => nav.push({ name: 'bookStats' })} />}
        </div>
      )}
    </main>
    {open === 'goal' && <GoalSheet g={d.data.goal ?? null} onClose={close} />}
    {quoting && <NoteSheet book={quoting} onClose={() => setQuoting(null)} />}
    {open === 'shelf' && <ListForm shelf onClose={close} onDone={(id) => nav.push({ name: 'list', id })} />}
    </>
  );
}
