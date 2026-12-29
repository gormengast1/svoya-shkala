import { useEffect, useRef, useState } from 'react';
import { api, type MyBook } from '../api/index.ts';
import { books, num, pages } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { LinkRow, SearchHead, Sec } from '../ui/Bits.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';
import { ListForm, ListRow } from '../lists/bits.tsx';
import { useAct } from '../people/bits.tsx';
import { BookMonth } from '../shelf/BookMonth.tsx';
import { QuoteCard } from '../shelf/QuoteCard.tsx';
import { Reading } from '../shelf/Reading.tsx';
import { Standing } from '../shelf/Spine.tsx';
import { YearPile } from '../shelf/YearPile.tsx';
import { GoalCard, GoalSheet } from './Goal.tsx';
import { ReadFile } from '../reader/ReadFile.tsx';
import { NoteSheet } from './NoteSheet.tsx';
import { SizeCard } from './Size.tsx';

export const useShelf = () => useLoad(() => api.books(), [], 'books');

// Вкладка «Книги»: что читаешь сейчас, что дальше и что прочитал.
export function Books() {
  const nav = useNav();
  const d = useShelf();
  const shelves = useLoad(() => (api.demo ? Promise.resolve({ items: [] }) : api.lists.mine()), [], 'lists');
  const [open, setOpen] = useState<'goal' | 'shelf' | null>(null);
  const [quoting, setQuoting] = useState<MyBook | null>(null);
  const { busy, act } = useAct();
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
  const own = shelves.data?.items.filter((l) => l.shelf) ?? [];

  return (
    <>
    <main className="screen">
      <SearchHead title={tr('Книги')} kind="book" />
      {now.length > 0 && <Sec title={tr('Читаю сейчас')} />}
      {now.length > 0 && <Reading books={now} onNote={setQuoting} />}
      {!now.length && (
        <div className="card">
          <h2>{all.length ? tr('Сейчас книги нет') : tr('Что читаешь?')}</h2>
          <p className="note">{want.length ? tr('Возьми одну из списка ниже и нажми «Начать читать»') : tr('Найди книгу и отмечай страницы: видно, сколько осталось и когда дочитаешь')}</p>
        </div>
      )}
      <ReadFile all={all} />
      {want.length > 0 && (
        <>
          <Sec title={tr('Дальше')} link={tr('Все {0}', num(want.length))} onClick={() => nav.push({ name: 'library', shelf: 'want' })} />
          <Standing
            books={want.slice(0, 40)}
            note={(b) => (b.pages ? pages(b.pages) : '')}
            action={(b) => <button className="btn small" disabled={busy} onClick={() => void act(() => api.setBook(b.id, { status: 'in_progress' }), tr('Теперь ты читаешь эту книгу'))}>{tr('Читать')}</button>}
          />
        </>
      )}
      <SizeCard want={want} />
      <YearPile all={all} />
      {!api.demo && <GoalCard g={d.data.goal ?? null} onEdit={() => setOpen('goal')} />}
      <BookMonth all={all} />
      {!!d.data.notes && <QuoteCard total={d.data.notes} />}
      {!api.demo && all.length > 0 && (
        <>
          <Sec title={tr('Свои полки')} />
          <div className="list">
            {own.map((l) => <ListRow key={l.id} l={l} />)}
            <LinkRow icon="plus" text={tr('Новая полка')} note={own.length ? undefined : tr('Например, «О кино», «На бумаге» или «Перечитать»')} onClick={() => setOpen('shelf')} />
          </div>
        </>
      )}
      {all.length > 0 && (
        <div className="list">
          <LinkRow icon="book" text={tr('Вся библиотека')} note={books(all.length)} onClick={() => nav.push({ name: 'library' })} />
        </div>
      )}
    </main>
    {open === 'goal' && <GoalSheet g={d.data.goal ?? null} onClose={close} />}
    {quoting && <NoteSheet book={quoting} onClose={() => setQuoting(null)} />}
    {open === 'shelf' && <ListForm shelf onClose={close} onDone={(id) => nav.push({ name: 'list', id })} />}
    </>
  );
}
