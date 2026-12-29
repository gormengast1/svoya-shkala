import { byAuthor, sameBook } from '@domain/books.ts';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { books } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { Sec } from '../ui/Bits.tsx';
import { BookTile, Progress } from '../ui/BookBits.tsx';
import { Marks } from '../ui/Marks.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useShelf } from './Books.tsx';
import { Row, useAdding, useFound } from './Search.tsx';

// Автор: какие его книги есть у тебя и что ещё он написал
export function Author({ who }: { who: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useShelf();
  const { adding, add } = useAdding();
  const f = useFound(who, 0, async (q) => {
    const [near, far] = await Promise.all([api.search(q, 'book'), api.bookSearch(q)]);
    const local = near.local.filter((w) => byAuthor(who, w.directors ?? []));
    return { local, far: far.items.filter((b) => byAuthor(who, b.authors) && !local.some((w) => sameBook({ title: w.title, authors: w.directors ?? [] }, b))) };
  });
  const mine = d.data?.items.filter((b) => byAuthor(who, b.directors ?? [])) ?? [];
  const have = (title: string, authors: string[]) => mine.some((m) => sameBook({ title: m.title, authors: m.directors ?? [] }, { title, authors }));
  const local = f.data?.local.filter((w) => !mine.some((m) => m.id === w.id)) ?? [];
  const far = f.data?.far.filter((b) => !have(b.title, b.authors)) ?? [];
  const open = (id: string) => nav.push({ name: 'book', id });
  return (
    <main className="screen">
      <h1>{who}</h1>
      {mine.length > 0 && (
        <>
          <Sec title={tr('У тебя: {0}', books(mine.length))} />
          <div className="grid">
            {mine.map((b) => <BookTile key={b.id} b={b}>{b.status === 'in_progress' || b.status === 'paused' ? <Progress b={b} /> : <Marks rating={b.rating} liked={b.liked} size={12} />}</BookTile>)}
          </div>
        </>
      )}
      <Sec title={mine.length ? tr('Другие книги') : tr('Книги')} />
      {f.error ? <ErrorBox error={f.error} retry={f.retry} /> : !f.data ? <Skeleton rows={4} /> : !local.length && !far.length ? <p className="note">{tr('Других книг в базах не нашлось')}</p> : (
        <div className="list" aria-busy={adding}>
          {local.map((w) => <Row key={w.id} w={w} book onClick={() => open(w.id)} />)}
          {far.map((b) => <Row key={JSON.stringify(b.refs)} w={{ ...b, directors: b.authors }} book off={adding} onClick={() => void add(() => api.addBook(b.refs), open)} />)}
        </div>
      )}
    </main>
  );
}
