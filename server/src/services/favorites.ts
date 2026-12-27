import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { listItems, lists, works } from '../db/schema.ts';
import { shownTitle, type Lang } from './titles.ts';

// Четыре любимых фильма на профиле: обычный список вида favorites4, один на человека.
export const FAVORITES = 4;

const mine = (userId: string) => and(eq(lists.ownerId, userId), eq(lists.kind, 'favorites4'));

export async function getFavorites(db: Db, userId: string, lang: Lang) {
  return db
    .select({ id: works.id, title: shownTitle(lang), year: works.year, poster: works.posterPath })
    .from(listItems)
    .innerJoin(lists, eq(lists.id, listItems.listId))
    .innerJoin(works, eq(works.id, listItems.workId))
    .where(mine(userId))
    .orderBy(asc(listItems.position));
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Импорт пишет несколько фильмов разом: замок на человека, чтобы не завести два списка.
async function listOf(tx: Tx, userId: string): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`favorites:${userId}`}))`);
  const found = await tx.query.lists.findFirst({ where: mine(userId) });
  if (found) return found.id;
  const [l] = await tx.insert(lists).values({ ownerId: userId, title: 'Любимые фильмы', kind: 'favorites4', ranked: true }).returning({ id: lists.id });
  return l!.id;
}

export async function setFavorites(db: Db, userId: string, ids: string[]) {
  await db.transaction(async (tx) => {
    const listId = await listOf(tx, userId);
    await tx.delete(listItems).where(eq(listItems.listId, listId));
    if (ids.length) await tx.insert(listItems).values(ids.map((workId, position) => ({ listId, workId, position })));
  });
}

// Из импорта: ставим на место, только если человек ещё не выбрал сам.
export async function placeFavorite(db: Db, userId: string, workId: string, position: number) {
  await db.transaction(async (tx) => {
    const listId = await listOf(tx, userId);
    const now = await tx.select().from(listItems).where(eq(listItems.listId, listId));
    if (now.length >= FAVORITES || now.some((x) => x.position === position || x.workId === workId)) return;
    await tx.insert(listItems).values({ listId, workId, position });
  });
}
