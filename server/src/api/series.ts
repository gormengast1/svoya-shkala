import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { episodeMarks, episodes, seasonRatings, userWorks, works } from '../db/schema.ts';
import { stepIndex } from '../domain/scale.ts';
import { isAired, left, nextEpisode, statusAfter, statusNow, upcoming, type Episode, type SeriesStatus } from '../domain/series.ts';
import { cleanMessage } from '../services/faults.ts';
import { fromRating2, toRating2 } from '../services/scaleStore.ts';
import { addSeries, refreshSeries, STALE } from '../services/series.ts';
import { shownTitle, type Lang } from '../services/titles.ts';
import type { Db } from '../db/client.ts';

const TMDB_LANG: Record<Lang, string> = { ru: 'ru-RU', uz: 'ru-RU', en: 'en-US' };
const MARKS = 3000; // самый длинный сериал в TMDB короче
const good = (r: number) => {
  try {
    return stepIndex(r) >= 0;
  } catch {
    return false;
  }
};
const rating = z.number().refine(good, 'Оценка от 0,5 до 5 с шагом 0,5').nullable();
// день по Ташкенту: серия, вышедшая сегодня, уже вышла
const tashkent = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

type Row = Episode & { workId: string; title: string | null; rating2: number | null; on: string | null };

export async function episodesOf(db: Pick<Db, 'execute'>, userId: string, ids: string[], lang: Lang): Promise<Map<string, Row[]>> {
  const by = new Map<string, Row[]>(ids.map((id) => [id, []]));
  if (!ids.length) return by;
  const r = await db.execute<Row & Record<string, unknown>>(sql`
    select e.id, e.work_id as "workId", e.season, e.number, ${lang === 'en' ? sql`coalesce(e.title_en, e.title)` : sql`e.title`} as title,
      e.air_date::text as "airDate", e.runtime_min as runtime, m.user_id is not null as seen, m.rating2, m.watched_on::text as "on"
    from episodes e left join episode_marks m on m.episode_id = e.id and m.user_id = ${userId}
    where e.work_id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) order by e.season, e.number`);
  for (const e of r.rows) by.get(e.workId)!.push(e);
  return by;
}

export async function seriesRoutes(app: FastifyInstance, { db, tmdb }: Deps) {
  const kept = new Map<Lang, { at: number; items: { tmdbId: number; title: string; year: number | null; poster: string | null }[] }>();
  app.get('/series/popular', async (req) => {
    requireUser(req);
    let popular = kept.get(req.lang);
    if (!popular || Date.now() - popular.at > 6 * 3600_000) {
      try {
        const found = await tmdb.trendingTv(TMDB_LANG[req.lang]);
        popular = { at: Date.now(), items: found.filter((c) => c.posterPath).map((c) => ({ tmdbId: Number(c.id), title: c.title, year: c.year, poster: c.posterPath ?? null })) };
        kept.set(req.lang, popular);
      } catch (e) {
        req.log.warn(cleanMessage(e));
      }
    }
    return { items: popular?.items ?? [] };
  });

  app.post('/series/tmdb/:tmdbId', async (req) => {
    requireUser(req);
    const { tmdbId } = z.object({ tmdbId: z.coerce.number().int().positive().max(2 ** 31 - 1) }).parse(req.params);
    const id = await addSeries(db, tmdb, tmdbId).catch((e: unknown) => {
      if (e instanceof Error && e.message.startsWith('TMDB 404')) throw new ApiError(404, 'work', 'Не нашли этот сериал');
      throw e;
    });
    return { id };
  });

  // Полка сериалов: что дальше, чего ждём, что отложено
  app.get('/me/series', async (req) => {
    const userId = requireUser(req);
    const today = tashkent();
    const shelf = await db.execute<{ id: string; title: string; year: number | null; poster: string | null; status: SeriesStatus; runtime: number | null; at: string; rating2: number | null }>(sql`
      select w.id, ${shownTitle(req.lang, 'w')} as title, w.year, w.poster_path as poster, u.status, w.runtime_min as runtime, u.updated_at as at,
        (select e.rating2 from entries e where e.work_id = w.id and e.user_id = u.user_id and e.rating2 is not null and e.unfinished_at_min is null
          order by e.watched_on desc nulls last, e.created_at desc limit 1) as rating2
      from user_works u join works w on w.id = u.work_id where u.user_id = ${userId} and w.kind = 'series' order by u.updated_at desc limit 1000`);
    // серии нужны только тем, где по ним что-то считаем
    const live = shelf.rows.filter((w) => ['in_progress', 'waiting', 'paused'].includes(w.status)).map((w) => w.id);
    const list = await episodesOf(db, userId, live, req.lang);
    const brief = (e: Row | null) => e && { id: e.id, season: e.season, number: e.number, title: e.title, airDate: e.airDate };
    return {
      items: shelf.rows.map(({ runtime, rating2, ...w }) => {
        const all = list.get(w.id) ?? [];
        return {
          ...w, rating: fromRating2(rating2), status: statusNow(w.status, all, today)!, next: brief(nextEpisode(all, today)), soon: brief(upcoming(all, today)),
          seen: all.filter((e) => e.seen).length, aired: all.filter((e) => isAired(e, today)).length, left: left(all, today, runtime),
        };
      }),
    };
  });

  async function series(req: FastifyRequest) {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, id), eq(works.kind, 'series')) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот сериал');
    return { userId, id, work };
  }

  async function view(userId: string, work: typeof works.$inferSelect, lang: Lang) {
    const today = tashkent();
    const all = (await episodesOf(db, userId, [work.id], lang)).get(work.id)!;
    const shelf = await db.query.userWorks.findFirst({ where: and(eq(userWorks.userId, userId), eq(userWorks.workId, work.id)) });
    const rated = new Map((await db.select().from(seasonRatings).where(and(eq(seasonRatings.userId, userId), eq(seasonRatings.workId, work.id)))).map((r) => [r.season, r.rating2]));
    return {
      status: statusNow((shelf?.status as SeriesStatus | undefined) ?? null, all, today),
      ended: !!work.ended,
      next: nextEpisode(all, today)?.id ?? null,
      soon: upcoming(all, today)?.id ?? null,
      left: left(all, today, work.runtimeMin),
      seasons: [...new Set(all.map((e) => e.season))].map((n) => ({
        number: n, rating: fromRating2(rated.get(n) ?? null),
        episodes: all.filter((e) => e.season === n).map((e) => ({ id: e.id, number: e.number, title: e.title, airDate: e.airDate, runtime: e.runtime, aired: isAired(e, today), seen: e.seen, on: e.on, rating: fromRating2(e.rating2) })),
      })),
    };
  }

  app.get('/works/:id/episodes', async (req) => {
    const { userId, work } = await series(req);
    if (work.tmdbId && !(work.refreshedAt && (work.ended || Date.now() - work.refreshedAt.getTime() < STALE))) {
      // не дождались: покажем что есть, новое допишется к следующему разу
      const asked = refreshSeries(db, tmdb, work.id, work.tmdbId).catch((e) => req.log.warn(cleanMessage(e)));
      await Promise.race([asked, new Promise((r) => setTimeout(r, 4_000))]);
    }
    return view(userId, work, req.lang);
  });

  // Отметить и снять. Ответ несёт обратную правку: «Вернуть» отправляет её сюда же, и день с оценкой не теряются
  app.put('/works/:id/episodes', async (req) => {
    const { userId, work } = await series(req);
    const b = z.object({
      mark: z.array(z.object({ id: z.string().uuid(), on: z.iso.date().refine((d) => d >= '1928-01-01' && d <= tomorrow(), 'Этот день ещё не наступил').nullable().default(null), rating: rating.default(null) })).max(MARKS).default([]),
      clear: z.array(z.string().uuid()).max(MARKS).default([]),
      status: z.enum(['want', 'waiting', 'in_progress', 'paused', 'dropped', 'done']).nullable().optional(), // только у «Вернуть»
    }).parse(req.body);
    const today = tashkent();
    const undo = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${userId}:${work.id}`}))`); // два быстрых нажатия «+ серия»
      const before = (await episodesOf(tx, userId, [work.id], 'ru')).get(work.id)!;
      const by = new Map(before.map((e) => [e.id, e]));
      const mark = [...new Map(b.mark.map((m) => [m.id, m])).values()].filter((m) => {
        const e = by.get(m.id);
        if (!e) throw new ApiError(404, 'episode', 'Не нашли эту серию');
        return !e.seen && isAired(e, today);
      });
      const clear = b.clear.map((id) => by.get(id)).filter((e): e is Row => !!e?.seen);
      if (mark.length) await tx.insert(episodeMarks).values(mark.map((m) => ({ userId, episodeId: m.id, watchedOn: m.on, rating2: m.rating == null ? null : toRating2(m.rating) }))).onConflictDoNothing();
      if (clear.length) await tx.delete(episodeMarks).where(and(eq(episodeMarks.userId, userId), inArray(episodeMarks.episodeId, clear.map((e) => e.id))));
      const shelf = await tx.query.userWorks.findFirst({ where: and(eq(userWorks.userId, userId), eq(userWorks.workId, work.id)) });
      const was = (shelf?.status as SeriesStatus | undefined) ?? null;
      const now = new Set([...before.filter((e) => e.seen).map((e) => e.id), ...mark.map((m) => m.id)]);
      for (const e of clear) now.delete(e.id);
      if (mark.length || clear.length || b.status !== undefined) {
        await setStatus(tx, userId, work.id, b.status !== undefined ? b.status : statusAfter(was, before.map((e) => ({ ...e, seen: now.has(e.id) })), !!work.ended, today));
      }
      return { mark: clear.map((e) => ({ id: e.id, on: e.on, rating: fromRating2(e.rating2) })), clear: mark.map((m) => m.id), status: was };
    });
    return { undo, series: await view(userId, work, req.lang) };
  });

  async function setStatus(tx: Pick<Db, 'insert' | 'delete'>, userId: string, workId: string, status: SeriesStatus | null) {
    if (status == null) await tx.delete(userWorks).where(and(eq(userWorks.userId, userId), eq(userWorks.workId, workId)));
    else await tx.insert(userWorks).values({ userId, workId, status }).onConflictDoUpdate({ target: [userWorks.userId, userWorks.workId], set: { status, updatedAt: new Date() } });
  }

  app.put('/works/:id/watching', async (req) => {
    const { userId, work } = await series(req);
    const { status } = z.object({ status: z.enum(['want', 'in_progress', 'paused', 'dropped', 'done']).nullable() }).parse(req.body);
    await setStatus(db, userId, work.id, status);
    return view(userId, work, req.lang);
  });

  app.put('/works/:id/episodes/:episodeId/rating', async (req) => {
    const { userId, work } = await series(req);
    const { episodeId } = z.object({ episodeId: z.string().uuid() }).parse(req.params);
    const { rating: r } = z.object({ rating }).parse(req.body);
    const done = await db.update(episodeMarks).set({ rating2: r == null ? null : toRating2(r) })
      .where(and(eq(episodeMarks.userId, userId), eq(episodeMarks.episodeId, episodeId), inArray(episodeMarks.episodeId, db.select({ id: episodes.id }).from(episodes).where(eq(episodes.workId, work.id)))))
      .returning({ id: episodeMarks.episodeId });
    if (!done.length) throw new ApiError(404, 'episode', 'Сначала отметь серию');
    return { ok: true };
  });

  app.put('/works/:id/seasons/:season/rating', async (req) => {
    const { userId, work } = await series(req);
    const { season } = z.object({ season: z.coerce.number().int().min(1).max(999) }).parse(req.params);
    const { rating: r } = z.object({ rating }).parse(req.body);
    if (!(await db.$count(episodes, and(eq(episodes.workId, work.id), eq(episodes.season, season))))) throw new ApiError(404, 'season', 'Не нашли этот сезон');
    if (r == null) await db.delete(seasonRatings).where(and(eq(seasonRatings.userId, userId), eq(seasonRatings.workId, work.id), eq(seasonRatings.season, season)));
    else await db.insert(seasonRatings).values({ userId, workId: work.id, season, rating2: toRating2(r) }).onConflictDoUpdate({ target: [seasonRatings.userId, seasonRatings.workId, seasonRatings.season], set: { rating2: toRating2(r) } });
    return { ok: true };
  });

  // Серии по дням для дневника. Отмеченное пачкой сюда не попадает: день неизвестен
  app.get('/me/series/days', async (req) => {
    const userId = requireUser(req);
    const { year } = z.object({ year: z.coerce.number().int().min(1900).max(2100) }).parse(req.query);
    const r = await db.execute<{ on: string; workId: string; title: string; year: number | null; poster: string | null; n: number; first: number[]; last: number[] }>(sql`
      select m.watched_on::text as "on", w.id as "workId", ${shownTitle(req.lang, 'w')} as title, w.year, w.poster_path as poster, count(*)::int as n,
        min(array[e.season, e.number]) as first, max(array[e.season, e.number]) as last
      from episode_marks m join episodes e on e.id = m.episode_id join works w on w.id = e.work_id
      where m.user_id = ${userId} and m.watched_on between ${`${year}-01-01`} and ${`${year}-12-31`}
      group by m.watched_on, w.id order by m.watched_on desc, max(m.at) desc`);
    return { items: r.rows };
  });
}
