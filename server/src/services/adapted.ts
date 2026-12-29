import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { works } from '../db/schema.ts';
import { isBook, type WikiBook } from '../domain/adapted.ts';
import { filmOf, type TmdbFilm } from '../domain/filmFacts.ts';
import { visibleTo } from '../api/books.ts';
import type { BookRefs, BooksClient } from './books.ts';
import { kept } from './filmFacts.ts';
import { fromRating2 } from './scaleStore.ts';
import { shownPoster } from './covers.ts';
import { shownTitle, type Lang } from './titles.ts';
import type { TmdbClient } from './tmdb.ts';
import type { Wiki } from './wikidata.ts';

const FRESH = 30 * 86_400_000; // новая экранизация появляется редко
const FILMS = 12;
const BOOKS = 3;

export interface AdaptedBook { id: string | null; refs: BookRefs | null; title: string; author: string; year: number | null; poster: string | null; status: string | null; rating: number | null }

// Книги, по которым снят фильм. Обложку и номера берём у наших источников книг
export async function booksOfFilm(d: { db: Db; wiki: Wiki; books: BooksClient }, userId: string, tmdbId: number, lang: Lang): Promise<AdaptedBook[]> {
  const found = await kept<WikiBook[]>(d.db, `adapted:film:${tmdbId}`, async () => (await d.wiki.booksOf(tmdbId)).slice(0, BOOKS), FRESH);
  return Promise.all(found.map(async (wiki, i) => {
    // источник книг молчит: показываем без обложки и в следующий раз спрашиваем снова
    const hit = await kept(d.db, `adapted:cover:${tmdbId}:${i}`, async () => {
      const r = await d.books.search(`${wiki.ru ?? wiki.en} ${wiki.authorsRu[0] ?? wiki.authorsEn[0] ?? ''}`.trim());
      const x = r.items.find((it) => isBook(wiki, it));
      if (!x && r.failed.length) throw new Error('источник книг не ответил');
      return { refs: x?.refs ?? {}, cover: x?.cover ?? null };
    }, FRESH).catch(() => ({ refs: {} as BookRefs, cover: null }));
    const b = { ...wiki, cover: hit.cover, refs: { ...(wiki.openlibrary && { openlibrary: wiki.openlibrary }), ...hit.refs } as BookRefs };
    const [title, authors] = lang === 'en' ? [b.en ?? b.ru, b.authorsEn.length ? b.authorsEn : b.authorsRu] : [b.ru ?? b.en, b.authorsRu.length ? b.authorsRu : b.authorsEn];
    const names = [b.ru, b.en].flatMap((t) => (t ? [t.toLowerCase()] : []));
    const ours = (await d.db
      .select({
        id: works.id, title: shownTitle(lang), original: works.originalTitle, authors: works.directors, year: works.year, poster: shownPoster(userId), ol: works.openLibraryId, google: works.googleBooksId, fantlab: works.fantlabId,
        status: sql<string | null>`(select u.status from user_works u where u.work_id = works.id and u.user_id = ${userId})`,
        rating2: sql<number | null>`(select e.rating2 from entries e where e.work_id = works.id and e.user_id = ${userId} and e.rating2 is not null and e.unfinished_at_min is null
          order by e.watched_on desc nulls last, e.created_at desc limit 1)`,
      })
      .from(works)
      .where(and(eq(works.kind, 'book'), visibleTo(userId), or(
        b.refs.openlibrary ? eq(works.openLibraryId, b.refs.openlibrary) : undefined,
        b.refs.google ? eq(works.googleBooksId, b.refs.google) : undefined,
        b.refs.fantlab ? eq(works.fantlabId, b.refs.fantlab) : undefined,
        inArray(sql`lower(${works.originalTitle})`, names),
      )))
      .limit(40))
      .filter((w) => (b.refs.openlibrary && w.ol === b.refs.openlibrary) || (b.refs.google && w.google === b.refs.google) || (b.refs.fantlab && w.fantlab === b.refs.fantlab) || isBook(b, { title: w.original, authors: w.authors ?? [] }))
      // одну книгу могли завести в двух изданиях: важнее та, что у человека на полке
      .sort((x, y) => Number(y.rating2 != null) - Number(x.rating2 != null) || Number(!!y.status) - Number(!!x.status))[0];
    return ours
      ? { id: ours.id, refs: null, title: ours.title, author: ours.authors?.join(', ') ?? '', year: ours.year, poster: ours.poster, status: ours.status, rating: fromRating2(ours.rating2) }
      : { id: null, refs: Object.keys(b.refs).length ? b.refs : null, title: title!, author: authors.join(', '), year: b.year, poster: b.cover, status: null, rating: null };
  }));
}

// Экранизации книги: из Wikidata только номера, название и постер на нужном языке у TMDB
export const filmsOfBook = (d: { db: Db; wiki: Wiki; tmdb: TmdbClient }, w: typeof works.$inferSelect, lang: Lang): Promise<TmdbFilm[]> =>
  kept(d.db, `adapted:book:${w.id}:${lang === 'en' ? 'en' : 'ru'}`, async () => {
    const ids = await d.wiki.filmsOf({ title: w.originalTitle, authors: w.directors ?? [], openlibrary: w.openLibraryId });
    const films = await Promise.all(ids.slice(0, FILMS).map((id) =>
      d.tmdb.movie(id, lang === 'en' ? 'en-US' : 'ru-RU').then(filmOf, (e: unknown) => {
        if (e instanceof Error && e.message.startsWith('TMDB 404')) return null; // фильм из TMDB убрали
        throw e;
      })));
    return films.filter((f) => !!f?.title).map((f) => f!).sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  }, FRESH);
