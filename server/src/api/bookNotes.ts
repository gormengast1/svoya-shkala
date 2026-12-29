import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import type { Db } from '../db/client.ts';
import { bookNotes, readingGoals, works } from '../db/schema.ts';
import { GOAL_MAX, goalYear, type Goal } from '../domain/goal.ts';
import { NOTE_TEXT, NOTES } from '../domain/notes.ts';
import { shownTitle } from '../services/titles.ts';
import { toss } from '../services/trash.ts';
import { visibleTo } from './books.ts';

const PAGE = 50;
const today = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10); // Ташкент

// Цель этого года, а в конце декабря, если её нет, — следующего
export async function goalOf(db: Db, userId: string, day = today()): Promise<Goal | null> {
  const r = await db.execute<Goal & Record<string, unknown>>(sql`
    select g.year, g.books, to_char(g.created_at at time zone 'Asia/Tashkent', 'YYYY-MM-DD') as since, c.done, c.before
    from reading_goals g,
      lateral (select count(*)::int as done, (count(*) filter (where first < (g.created_at at time zone 'Asia/Tashkent')::date))::int as before
        from (select min(e.watched_on) as first from entries e join works w on w.id = e.work_id and w.kind = 'book'
          where e.user_id = g.user_id and e.unfinished_at_min is null and extract(year from e.watched_on) = g.year group by e.work_id) x) c
    where g.user_id = ${userId} and g.year in (${Number(day.slice(0, 4))}, ${goalYear(day)}) order by g.year limit 1`);
  return r.rows[0] ?? null;
}

// Цитаты, заметки и цель видит только хозяин: в профиль и ленту они не попадают
export async function bookNoteRoutes(app: FastifyInstance, { db }: Deps) {
  const idOf = (req: { params: unknown }) => z.object({ id: z.string().uuid() }).parse(req.params).id;

  // Все подряд, новые сверху, или по одной книге в порядке страниц
  app.get('/me/notes', async (req) => {
    const userId = requireUser(req);
    const { work, offset } = z.object({ work: z.string().uuid().optional(), offset: z.coerce.number().int().min(0).max(NOTES).default(0) }).parse(req.query);
    const limit = work ? NOTES : PAGE;
    const r = await db.execute(sql`
      select n.id, n.work_id as "workId", n.quote, n.page, n.body, to_char(n.created_at at time zone 'Asia/Tashkent', 'YYYY-MM-DD') as "on",
        ${shownTitle(req.lang, 'w')} as title, w.directors, coalesce(u.custom_poster, w.poster_path) as poster
      from book_notes n join works w on w.id = n.work_id left join user_works u on u.user_id = n.user_id and u.work_id = n.work_id
      where n.user_id = ${userId} ${work ? sql`and n.work_id = ${work} order by n.page nulls last, n.created_at, n.id` : sql`order by n.created_at desc, n.id`}
      limit ${limit + 1} offset ${offset}`);
    return { items: r.rows.slice(0, limit), next: r.rows.length > limit ? offset + limit : null };
  });

  // Новая, правка и «Вернуть» после удаления: всё одним запросом
  app.put('/me/notes/:id', async (req) => {
    const userId = requireUser(req);
    const id = idOf(req);
    const b = z.object({ workId: z.string().uuid(), quote: z.boolean(), page: z.number().int().min(1).max(10_000).nullable(), body: z.string().trim().min(1).max(NOTE_TEXT) }).parse(req.body);
    if (!(await db.$count(works, and(eq(works.id, b.workId), eq(works.kind, 'book'), visibleTo(userId))))) throw new ApiError(404, 'work', 'Не нашли эту книгу');
    const old = await db.query.bookNotes.findFirst({ where: eq(bookNotes.id, id) });
    if (old && old.userId !== userId) throw new ApiError(404, 'note', 'Такой заметки нет');
    if (!old && (await db.$count(bookNotes, eq(bookNotes.userId, userId))) >= NOTES) throw new ApiError(400, 'notes-full', 'Больше 5000 цитат и заметок пока нельзя');
    const { quote, page, body } = b;
    await db.insert(bookNotes).values({ id, userId, ...b }).onConflictDoUpdate({ target: bookNotes.id, set: { quote, page, body }, setWhere: eq(bookNotes.userId, userId) });
    return { ok: true };
  });

  app.delete('/me/notes/:id', async (req) => {
    const userId = requireUser(req);
    const r = await db.execute<{ note: { work_id: string } }>(sql`delete from book_notes n where n.id = ${idOf(req)} and n.user_id = ${userId} returning to_jsonb(n) as note`);
    const n = r.rows[0]?.note;
    return { ok: true, trash: n ? await toss(db, userId, 'note', n.work_id, { note: n }) : null };
  });

  app.put('/me/goal', async (req) => {
    const userId = requireUser(req);
    const { year, books } = z.object({ year: z.number().int(), books: z.number().int().min(1).max(GOAL_MAX).nullable() }).parse(req.body);
    const day = today();
    if (year !== Number(day.slice(0, 4)) && year !== goalYear(day)) throw new ApiError(400, 'year', 'Цель можно поставить только на этот год');
    if (books == null) await db.delete(readingGoals).where(and(eq(readingGoals.userId, userId), eq(readingGoals.year, year)));
    else await db.insert(readingGoals).values({ userId, year, books }).onConflictDoUpdate({ target: [readingGoals.userId, readingGoals.year], set: { books } });
    return { ok: true };
  });
}
