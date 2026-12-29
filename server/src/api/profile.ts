import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { entries, reviews, works } from '../db/schema.ts';
import { FAVORITES, getFavorites, setFavorites } from '../services/favorites.ts';
import { fromRating2 } from '../services/scaleStore.ts';
import { visibleTo } from './books.ts';
import { shownPoster } from '../services/covers.ts';
import { shownTitle } from '../services/titles.ts';

const SORTS = {
  recent: sql`s.watched_on desc nulls last, s.created_at desc`,
  rating: sql`s.rating2 desc nulls last, s.watched_on desc nulls last, title`,
  year: sql`w.year desc nulls last, title`,
  title: sql`title`,
  views: sql`s.views desc, s.watched_on desc nulls last`,
  runtime: sql`w.runtime_min desc, s.rating2 desc nulls last`,
};

// Профиль: любимые, счётчики, сетка всего просмотренного и рецензии.
export async function profileRoutes(app: FastifyInstance, { db }: Deps) {
  app.get('/me/profile', async (req) => {
    const userId = requireUser(req);
    const r = await db.execute<{ films: number; books: number; diary: number; liked: number; reviews: number; want: number; series: number }>(sql`
      select count(distinct e.work_id) filter (where w.kind = 'film')::int as films,
             (select count(*)::int from user_works u join works k on k.id = u.work_id where u.user_id = ${userId} and u.status = 'done' and k.kind = 'book') as books,
             count(*) filter (where e.watched_on is not null)::int as diary,
             count(distinct e.work_id) filter (where e.liked and w.kind = 'film')::int as liked,
             count(r.id)::int as reviews,
             (select count(*)::int from user_works u join works k on k.id = u.work_id where u.user_id = ${userId} and u.status = 'want' and k.kind = 'film') as want,
             (select count(*)::int from user_works u join works k on k.id = u.work_id where u.user_id = ${userId} and k.kind = 'series') as series
      from entries e join works w on w.id = e.work_id left join reviews r on r.entry_id = e.id
      where e.user_id = ${userId}`);
    // Фильмы года считаем как в итогах (domain/recap.ts): каждый один раз, недосмотренные не в счёт
    const years = await db.execute<{ year: number; n: number; books: number }>(sql`
      select extract(year from e.watched_on)::int as year, count(distinct e.work_id) filter (where w.kind = 'film' and e.unfinished_at_min is null)::int as n, count(*) filter (where w.kind = 'book')::int as books
      from entries e join works w on w.id = e.work_id where e.user_id = ${userId} and e.watched_on is not null group by 1 order by 1 desc`);
    return { favorites: await getFavorites(db, userId, req.lang), counts: r.rows[0]!, years: years.rows };
  });

  // Страны всего, что посмотрел. unknown — у скольких фильмов страну ещё не узнали в TMDB
  app.get('/me/countries', async (req) => {
    const userId = requireUser(req);
    const mine = sql`select distinct w.id, w.countries from entries e join works w on w.id = e.work_id where e.user_id = ${userId} and w.kind = 'film'`;
    const items = await db.execute<{ code: string; n: number }>(sql`select c as code, count(*)::int as n from (${mine}) f, unnest(f.countries) c group by 1 order by 2 desc, 1`);
    const rest = await db.execute<{ n: number }>(sql`select count(*)::int as n from (${mine}) f where coalesce(cardinality(f.countries), 0) = 0`);
    return { items: items.rows, unknown: rest.rows[0]!.n };
  });

  app.put('/me/favorites', async (req) => {
    const userId = requireUser(req);
    const { ids } = z.object({ ids: z.array(z.string().uuid()).max(FAVORITES) }).parse(req.body);
    const unique = [...new Set(ids)];
    if (unique.length) {
      const known = await db.select({ id: works.id }).from(works).where(and(inArray(works.id, unique), visibleTo(userId)));
      if (known.length !== unique.length) throw new ApiError(404, 'work', 'Не нашли этот фильм');
    }
    await setFavorites(db, userId, unique);
    return { ok: true };
  });

  // Сетка постеров: один фильм один раз, оценка последняя (правило шкалы), дата последнего просмотра.
  app.get('/me/films', async (req) => {
    const userId = requireUser(req);
    const q = z
      .object({
        sort: z.enum(['recent', 'rating', 'year', 'title', 'views', 'runtime']).default('recent'),
        rating: z.coerce.number().min(0.5).max(5).optional(),
        min: z.coerce.number().min(0.5).max(5).optional(), // оценка не ниже
        maxMin: z.coerce.number().int().min(1).max(1000).optional(), // не длиннее, минут
        liked: z.enum(['1']).optional(),
        again: z.enum(['1']).optional(), // смотрел два раза и больше
        country: z.string().regex(/^[A-Z]{2}$/).optional(),
        offset: z.coerce.number().int().min(0).default(0),
        limit: z.coerce.number().int().min(1).max(3000).default(60),
      })
      .parse(req.query);
    const rows = await db.execute<{
      id: string; title: string; year: number | null; poster: string | null; rating2: number | null; liked: boolean; views: number;
      runtime: number | null; directors: string[] | null; total: number;
    }>(sql`
      select w.id, ${shownTitle(req.lang, 'w')} as title, w.year, w.poster_path as poster, s.rating2, s.liked, s.views, w.runtime_min as runtime, w.directors,
        count(*) over ()::int as total
      from (
        select e.work_id, max(e.watched_on) as watched_on, max(e.created_at) as created_at, bool_or(e.liked) as liked, count(*)::int as views,
               (array_agg(e.rating2 order by e.watched_on desc nulls last, e.created_at desc)
                 filter (where e.rating2 is not null and e.unfinished_at_min is null))[1] as rating2
        from entries e where e.user_id = ${userId} group by e.work_id
      ) s
      join works w on w.id = s.work_id and w.kind = 'film'
      where true
        ${q.rating == null ? sql`` : sql`and s.rating2 = ${Math.round(q.rating * 2)}`}
        ${q.min == null ? sql`` : sql`and s.rating2 >= ${Math.round(q.min * 2)}`}
        ${q.maxMin == null ? sql`` : sql`and w.runtime_min <= ${q.maxMin}`}
        ${q.liked ? sql`and s.liked` : sql``}
        ${q.again ? sql`and s.views > 1` : sql``}
        ${q.country ? sql`and ${q.country} = any(w.countries)` : sql``}
      order by ${SORTS[q.sort]}, w.id
      limit ${q.limit} offset ${q.offset}`);
    const total = rows.rows[0]?.total ?? 0;
    return {
      items: rows.rows.map(({ rating2, total: _, ...w }) => ({ ...w, rating: fromRating2(rating2) })),
      total,
      next: q.offset + rows.rows.length < total ? q.offset + rows.rows.length : null,
    };
  });

  app.get('/me/reviews', async (req) => {
    const userId = requireUser(req);
    const { offset } = z.object({ offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    const LIMIT = 20;
    const rows = await db
      .select({
        id: entries.id, workId: works.id, kind: works.kind, title: shownTitle(req.lang), year: works.year, directors: works.directors, poster: shownPoster(userId), watchedOn: entries.watchedOn,
        rating2: entries.rating2, liked: entries.liked, body: reviews.body, spoiler: reviews.spoiler,
      })
      .from(reviews)
      .innerJoin(entries, eq(entries.id, reviews.entryId))
      .innerJoin(works, eq(works.id, entries.workId))
      .where(eq(entries.userId, userId))
      .orderBy(sql`${entries.watchedOn} desc nulls last`, desc(entries.createdAt))
      .limit(LIMIT)
      .offset(offset);
    return { items: rows.map(({ rating2, ...x }) => ({ ...x, rating: fromRating2(rating2) })), next: rows.length === LIMIT ? offset + LIMIT : null };
  });
}
