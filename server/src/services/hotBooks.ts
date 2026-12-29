import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { tmdbKept } from '../db/schema.ts';
import { sameBook } from '../domain/books.ts';
import { HOT, hotKey, type HotBook } from '../domain/hotBooks.ts';
import type { Jobs } from '../jobs/queue.ts';
import type { BookRefs, BooksClient } from './books.ts';

// Обложки и номера книг из рейтингов. Ищем один раз, потом они лежат в базе
const KEY = 'books.hot';
const AGAIN = 24 * 3600_000; // не нашли сегодня: завтра попробуем снова
export type HotFound = Record<string, { refs: BookRefs; cover: string | null }>;
const ALL = [...new Map(HOT.flatMap((l) => l.books).filter((b) => !b.part).map((b) => [hotKey(b), b])).values()];

const read = async (db: Db) => {
  const row = await db.query.tmdbKept.findFirst({ where: eq(tmdbKept.key, KEY) });
  return { at: row?.at.getTime() ?? 0, found: (row?.data ?? {}) as HotFound };
};

export async function hotFound(db: Db, jobs: Jobs): Promise<HotFound> {
  const { at, found } = await read(db);
  if (Date.now() - at > AGAIN && ALL.some((b) => !found[hotKey(b)]?.cover)) await jobs.send('books.hot', {}, { singletonKey: 'now' });
  return found;
}

export async function findHot(db: Db, books: BooksClient, until: number, pause = 1000): Promise<void> {
  const { found } = await read(db);
  // пишем после каждой книги: время вышло или источник упал, найденное остаётся
  const save = () => db.insert(tmdbKept).values({ key: KEY, data: found }).onConflictDoUpdate({ target: tmdbKept.key, set: { data: found, at: new Date() } });
  await save();
  for (const b of ALL) {
    if (found[hotKey(b)]?.cover || Date.now() > until) continue;
    const hit = await look(books, b);
    if (hit) (found[hotKey(b)] = hit), await save();
    await new Promise((r) => setTimeout(r, pause)); // Open Library просит не чаще раза в секунду
  }
}

async function look(books: BooksClient, b: HotBook) {
  let any: HotFound[string] | null = null;
  for (const title of [b.title, b.uz]) {
    if (!title) continue;
    const r = await books.search(`${title} ${b.author.split(',')[0]}`).catch(() => null);
    // узбекские книги подписаны латиницей: автора там сверить не с чем, хватает точного названия
    const same = (r?.items ?? []).filter((x) => sameBook({ title: x.title, authors: title === b.uz ? x.authors : [b.author] }, { title, authors: x.authors }));
    const hit = same.find((x) => x.cover) ?? same[0];
    if (hit) any ??= { refs: hit.refs, cover: hit.cover };
    if (hit?.cover) return { refs: hit.refs, cover: hit.cover };
  }
  return any;
}
