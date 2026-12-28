import { useState } from 'react';
import { api, type MyBook } from '../api/index.ts';
import { books, num } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { LinkRow, SearchHead, Sec } from '../ui/Bits.tsx';
import { BookTile, PageLine, Progress } from '../ui/BookBits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';
import { ListForm, ListRow } from '../lists/bits.tsx';
import { GoalCard, GoalSheet } from './Goal.tsx';
import { NoteSheet } from './NoteSheet.tsx';
import { SizeCard } from './Size.tsx';

export const useShelf = () => useLoad(() => api.books(), [], 'books');

// Вкладка «Книги»: что читаешь сейчас, что дальше и что прочитал.
export function Books() {
  const nav = useNav();
  const d = useShelf();
  const shelves = useLoad(() => (api.demo ? Promise.resolve({ items: [] }) : api.lists.mine()), [], 'lists');
  const [open, setOpen] = useState<'goal' | 'note' | 'shelf' | null>(null);
  const close = () => setOpen(null);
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
  const [now, ...more] = on('in_progress');
  const want = on('want');
  const done = on('done');
  const own = shelves.data?.items.filter((l) => l.shelf) ?? [];

  return (
    <>
    <main className="screen">
      <SearchHead title={tr('Книги')} kind="book" />
      {now && <Sec title={tr('Читаю сейчас')} />}
      {now && (
        <div className="card" style={{ gap: 16 }}>
          <button className="top" onClick={() => nav.push({ name: 'book', id: now.id })}>
            <Poster title={now.title} path={now.poster} author={now.directors?.join(', ') ?? ''} big w={96} />
            <span className="col grow" style={{ gap: 8 }}>
              <span className="serif t20">{now.title}</span>
              <span className="note">{now.directors?.join(', ')}</span>
              <Progress b={now} />
              <PageLine b={now} time />
            </span>
          </button>
          <div className="btns">
            <button className="btn btn-main" onClick={() => nav.page(now.id)}>{tr('Отметить')}</button>
            <button className="btn" onClick={() => nav.log(now.id)}>{tr('Дочитал')}</button>
          </div>
          {!api.demo && <button className="link" onClick={() => setOpen('note')}>{tr('Сохранить цитату или мысль')}</button>}
        </div>
      )}
      {!now && (
        <div className="card">
          <h2>{all.length ? tr('Сейчас книги нет') : tr('Что читаешь?')}</h2>
          <p className="note">{want.length ? tr('Возьми одну из списка ниже и нажми «Начать читать»') : tr('Найди книгу и отмечай страницы: видно, сколько осталось и когда дочитаешь')}</p>
        </div>
      )}
      {!api.demo && <GoalCard g={d.data.goal ?? null} onEdit={() => setOpen('goal')} />}
      {more.length > 0 && (
        <>
          <Sec title={tr('Ещё читаю')} />
          <div className="list">
            {more.map((b) => (
              <button key={b.id} onClick={() => nav.push({ name: 'book', id: b.id })}>
                <Poster title={b.title} path={b.poster} author={b.directors?.join(', ') ?? ''} w={40} />
                <span className="col grow">
                  <b className="t16">{b.title}</b>
                  <Progress b={b} />
                  <PageLine b={b} />
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
        </>
      )}
      {want.length > 0 && (
        <>
          <Sec title={tr('Дальше')} link={tr('Все {0}', num(want.length))} onClick={() => nav.push({ name: 'library', shelf: 'want' })} />
          <div className="rail">{want.slice(0, 14).map((b) => <BookTile key={b.id} b={b} />)}</div>
        </>
      )}
      <SizeCard want={want} />
      {done.length > 0 && (
        <>
          <Sec title={tr('Прочитал')} link={tr('Все {0}', num(done.length))} onClick={() => nav.push({ name: 'library', shelf: 'done' })} />
          <div className="rail">{done.slice(0, 14).map((b) => <BookTile key={b.id} b={b}><Marks rating={b.rating} liked={b.liked} size={12} /></BookTile>)}</div>
        </>
      )}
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
          {!!d.data.notes && <LinkRow icon="comment" text={tr('Цитаты и заметки')} note={num(d.data.notes)} onClick={() => nav.push({ name: 'notes' })} />}
        </div>
      )}
    </main>
    {open === 'goal' && <GoalSheet g={d.data.goal ?? null} onClose={close} />}
    {open === 'note' && now && <NoteSheet book={now} onClose={close} />}
    {open === 'shelf' && <ListForm shelf onClose={close} onDone={(id) => nav.push({ name: 'list', id })} />}
    </>
  );
}
