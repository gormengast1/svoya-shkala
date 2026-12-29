import { useState } from 'react';
import { api, type AdaptedBook, type Seen } from '../api/index.ts';
import { rating as fmt } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav, type Route } from '../nav.tsx';
import { haptic } from '../tg.ts';
import { Sec } from '../ui/Bits.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { useToast } from '../ui/Toast.tsx';
import { say } from './history.tsx';
import { SHELVES } from './Library.tsx';

// Книга фильма и фильмы по книге. Обе оценки есть, значит сразу и говорим, что понравилось больше
function verdict(book: number | null, film: number | null) {
  if (book == null || film == null) return null;
  if (book === film) return tr('Книга и фильм: оба на {0}', fmt(book));
  return book > film ? tr('Книга {0}, фильм {1}: книга понравилась больше', fmt(book), fmt(film)) : tr('Книга {0}, фильм {1}: фильм понравился больше', fmt(book), fmt(film));
}

// Карточки может ещё не быть в каталоге: заводим при первом открытии
function useOpen() {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function open(name: 'film' | 'book', get: () => Promise<{ id: string }>) {
    setBusy(true);
    try {
      nav.push({ name, id: (await get()).id } as Route);
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: say(e, tr('Не получилось открыть')) });
    } finally {
      setBusy(false);
    }
  }
  return { busy, open };
}

export function BookOf({ books, film }: { books: AdaptedBook[]; film: number | null }) {
  const { busy, open } = useOpen();
  if (!books.length) return null;
  return (
    <>
      <Sec title={tr('Снято по книге')} />
      <div className="list" aria-busy={busy}>
        {books.map((b) => {
          const shelf = b.status && SHELVES.find(([s]) => s === b.status)?.[1];
          const both = verdict(b.rating, film);
          const inside = (
            <>
              <Poster title={b.title} path={b.poster} author={b.author} w={40} />
              <span className="grow">
                <b className="t16" lang={titleLang} style={{ display: 'block' }}>{b.title}</b>
                <span className="note" style={{ display: 'block' }}>{[b.author, b.year].filter(Boolean).join(', ')}</span>
                {both ? <span className="m" style={{ display: 'block' }}>{both}</span> : b.rating != null ? <Marks rating={b.rating} /> : shelf && <span className="m">{shelf}</span>}
              </span>
            </>
          );
          const get = b.id ? () => Promise.resolve({ id: b.id! }) : b.refs ? () => api.addBook(b.refs!) : null;
          const key = b.id ?? b.title;
          // ни в одном источнике книги нет: открывать нечего, но сказать о ней стоит
          return get ? <button key={key} disabled={busy} onClick={() => void open('book', get)}>{inside}</button> : <div key={key} className="row">{inside}</div>;
        })}
      </div>
    </>
  );
}

const FIRST = 3;
export function FilmsOf({ films, book }: { films: Seen[]; book: number | null }) {
  const { busy, open } = useOpen();
  const [all, setAll] = useState(false);
  if (!films.length) return null;
  // сначала те, что смотрел: ради них сюда и заглядывают
  const sorted = [...films].sort((a, b) => Number(b.seen) - Number(a.seen));
  return (
    <>
      <Sec title={films.length > 1 ? tr('Экранизации') : tr('Экранизация')} link={!all && films.length > FIRST ? tr('Все {0}', films.length) : undefined} onClick={() => setAll(true)} />
      <div className="list" aria-busy={busy}>
        {(all ? sorted : sorted.slice(0, FIRST)).map((f) => {
          const both = verdict(book, f.rating);
          return (
            <button key={f.tmdbId} disabled={busy} onClick={() => void open('film', () => api.addTmdb(f.tmdbId))}>
              <Poster title={f.title} path={f.poster} w={40} />
              <span className="grow">
                <b className="t16" lang={titleLang} style={{ display: 'block' }}>{f.title}</b>
                {f.year && <span className="note" style={{ display: 'block' }}>{f.year}</span>}
                {both ? <span className="m" style={{ display: 'block' }}>{both}</span> : f.rating != null ? <Marks rating={f.rating} /> : f.seen && <span className="m">{tr('Смотрел')}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
