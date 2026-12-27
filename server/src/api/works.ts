import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, arrayOverlaps, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { entries, reviews, userWorks, works, workTexts } from '../db/schema.ts';
import { fromRating2, getScale, type ScaleKind } from '../services/scaleStore.ts';
import { lastRated } from '../services/lastRated.ts';
import { bookSources } from '../services/books.ts';
import { shownPoster } from '../services/covers.ts';
import { readingOf, visibleTo } from './books.ts';
import { saveTexts, shownText, shownTitle, translateOne, type Lang } from '../services/titles.ts';
import { directorsOf } from '../services/tmdb.ts';
import { peersByStep } from '../domain/peers.ts';
import { percentile, percentileLabel, scaleState } from '../domain/scale.ts';

const TMDB_LANG: Record<Lang, string> = { ru: 'ru-RU', uz: 'ru-RU', en: 'en-US' }; // узбекских названий мало, ищем русские

export async function workRoutes(app: FastifyInstance, { db, tmdb }: Deps) {
  // Поиск: сначала наш каталог, потом TMDB (фильмы, которых у нас ещё нет).
  app.get('/search', async (req) => {
    const userId = requireUser(req);
    const q = z.object({ q: z.string().min(1).max(200), kind: z.enum(['film', 'series', 'book']).optional() }).parse(req.query);
    const like = `%${q.q}%`;
    const local = await db
      .selectDistinctOn([works.id], { id: works.id, kind: works.kind, title: shownTitle(req.lang), year: works.year, poster: shownPoster(userId), directors: works.directors })
      .from(works)
      .leftJoin(workTexts, eq(workTexts.workId, works.id))
      .where(and(visibleTo(userId), or(ilike(works.originalTitle, like), ilike(workTexts.title, like), q.kind === 'book' ? sql`array_to_string(${works.directors}, ' ') ilike ${like}` : undefined), q.kind ? eq(works.kind, q.kind) : undefined))
      .limit(20);

    let external: { tmdbId: number; title: string; year: number | null; poster: string | null }[] = [];
    if (local.length < 5 && (!q.kind || q.kind === 'film')) {
      try {
        external = (await tmdb.searchMovie(q.q, null, TMDB_LANG[req.lang])).slice(0, 10).map((c) => ({ tmdbId: Number(c.id), title: c.title, year: c.year, poster: c.posterPath ?? null }));
      } catch (e) {
        req.log.warn(e, 'TMDB недоступен — показываем только наш каталог');
      }
    }
    return { local, external };
  });

  // «Популярно на неделе»: список один на всех с тем же языком, у TMDB спрашиваем раз в шесть часов.
  const kept = new Map<Lang, { at: number; items: { tmdbId: number; title: string; year: number | null; poster: string | null }[] }>();
  app.get('/popular', async (req) => {
    requireUser(req);
    let popular = kept.get(req.lang);
    if (!popular || Date.now() - popular.at > 6 * 3600_000) {
      try {
        const found = await tmdb.trending(TMDB_LANG[req.lang]);
        popular = { at: Date.now(), items: found.filter((c) => c.posterPath).map((c) => ({ tmdbId: Number(c.id), title: c.title, year: c.year, poster: c.posterPath ?? null })) };
        kept.set(req.lang, popular);
      } catch (e) {
        req.log.warn(e, 'TMDB недоступен: показываем прошлый список');
      }
    }
    return { items: popular?.items ?? [] };
  });

  // Добавить фильм из TMDB в наш каталог при первом открытии.
  app.post('/works/tmdb/:tmdbId', async (req) => {
    requireUser(req);
    const { tmdbId } = z.object({ tmdbId: z.coerce.number().int().positive() }).parse(req.params);
    const existing = await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) });
    if (existing) return { id: existing.id };
    const m = (await tmdb.movie(tmdbId)) as {
      title: string; original_title: string; release_date?: string; runtime?: number; overview?: string;
      poster_path?: string; backdrop_path?: string | null; popularity?: number; genres?: { name: string }[]; production_countries?: { iso_3166_1: string }[];
      credits?: { crew?: { job?: string; name?: string }[] };
    };
    const [w] = await db
      .insert(works)
      .values({
        kind: 'film',
        tmdbId,
        originalTitle: m.original_title,
        year: m.release_date ? Number(m.release_date.slice(0, 4)) : null,
        releaseDate: m.release_date || null,
        runtimeMin: m.runtime ?? null,
        posterPath: m.poster_path ?? null,
        backdropPath: m.backdrop_path ?? null,
        popularity: m.popularity ?? null,
        genres: m.genres?.map((g) => g.name),
        countries: m.production_countries?.map((c) => c.iso_3166_1),
        directors: directorsOf(m),
        refreshedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: works.id });
    const id = w?.id ?? (await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) }))!.id;
    await saveTexts(db, id, m);
    return { id };
  });

  // Карточка: работа + твоя оценка на твоей шкале + средняя наших пользователей.
  app.get('/works/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, id), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    const readTexts = () => db.select().from(workTexts).where(eq(workTexts.workId, id));
    let texts = await readTexts();
    if (req.lang !== 'ru' && work.tmdbId && work.kind === 'film' && !texts.some((t) => t.lang === 'en')) {
      // не дождались: покажем что есть, перевод допишется к следующему разу
      const asked = translateOne(db, tmdb, id).catch((e) => req.log.warn(e, 'Перевод карточки не пришёл'));
      await Promise.race([asked, new Promise((r) => setTimeout(r, 4_000))]);
      texts = await readTexts();
    }
    const text = shownText(texts, req.lang, work.originalTitle);

    const rows = await db
      .select({ e: entries, review: reviews.body, spoiler: reviews.spoiler })
      .from(entries)
      .leftJoin(reviews, eq(reviews.entryId, entries.id))
      .where(and(eq(entries.userId, userId), eq(entries.workId, id)))
      .orderBy(sql`${entries.watchedOn} desc nulls last`, desc(entries.createdAt));
    const mine = rows.map((r) => ({ ...r.e, review: r.review, spoiler: r.spoiler }));
    const scaleKind: ScaleKind = work.kind === 'book' ? 'book' : 'film';
    const last = mine.find((e) => e.rating2 != null && e.unfinishedAtMin == null);
    const counts = await getScale(db, userId, scaleKind);
    const rating = fromRating2(last?.rating2 ?? null);
    const p = rating != null && scaleState(counts).ready ? percentile(counts, rating) : null;

    const [stats] = await db
      .select({ avg: sql<number | null>`avg(${entries.rating2})::float / 2`, n: sql<number>`count(distinct ${entries.userId})::int` })
      .from(entries)
      .where(and(eq(entries.workId, id), eq(entries.hidden, false)));

    const status = await db.query.userWorks.findFirst({ where: and(eq(userWorks.userId, userId), eq(userWorks.workId, id)) });

    // В подзапросе works.id пишем словами: drizzle без join подставил бы просто "id", то есть id записи.
    // Ещё у того же режиссёра: и виденное (с твоей оценкой), и то, что есть в каталоге.
    const more = work.directors?.length
      ? await db
          .select({
            id: works.id, title: shownTitle(req.lang), year: works.year, poster: shownPoster(userId),
            rating2: sql<number | null>`(select e.rating2 from entries e where e.work_id = works.id and e.user_id = ${userId}
              and e.rating2 is not null and e.unfinished_at_min is null
              order by e.watched_on desc nulls last, e.created_at desc limit 1)`,
          })
          .from(works)
          .where(and(eq(works.kind, work.kind), visibleTo(userId), ne(works.id, id), arrayOverlaps(works.directors, work.directors)))
          .orderBy(desc(works.popularity))
          .limit(20)
      : [];

    const reading = work.kind === 'book' ? await readingOf(db, userId, id) : null;
    return {
      work: { ...work, posterPath: reading?.cover ?? work.posterPath, addedBy: undefined },
      own: work.addedBy === userId,
      reading: reading && { status: reading.status, page: reading.page, pages: reading.pages ?? work.pages, ownCover: !!reading.cover, week: reading.week },
      sources: bookSources(work),
      want: status?.status === 'want',
      title: text.title,
      overview: text.overview,
      overviewByAi: text.byAi,
      overviewLang: work.kind === 'film' ? text.overviewLang : null,
      my: {
        rating,
        percentile: p,
        label: p == null ? null : percentileLabel(p),
        scale: counts, // готова ли шкала, решает scaleState: столбики нужны и до десяти оценок
        ratedEntry: last?.id ?? null, // чью оценку менять, когда двигают шкалу на карточке
        liked: mine.some((e) => e.liked),
        history: mine.map((e) => ({ id: e.id, watchedOn: e.watchedOn, rating: fromRating2(e.rating2), rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema, review: e.review, spoiler: !!e.spoiler })),
      },
      // пока смотрели двое-трое, по средней видно чужую оценку
      community: (stats?.n ?? 0) >= 5 ? { average: stats!.avg, watchers: stats!.n } : { average: null, watchers: 0 },
      more: more.map(({ rating2, ...w }) => ({ ...w, rating: fromRating2(rating2) })),
      attribution: work.tmdbId ? 'Данные TMDB' : null,
    };
  });

  // «Наравне с…»: по ряду фильмов на каждый шаг шкалы.
  app.get('/works/:id/peers', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: eq(works.id, id) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    return { steps: peersByStep(work, await lastRated(db, userId, work.kind === 'book' ? 'book' : 'film', req.lang)) };
  });
}
