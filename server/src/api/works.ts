import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, arrayOverlaps, desc, eq, ne, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { entries, reviews, userWorks, works, workTexts } from '../db/schema.ts';
import { fromRating2, getScale, type ScaleKind } from '../services/scaleStore.ts';
import { lastRated } from '../services/lastRated.ts';
import { bookSources } from '../services/books.ts';
import { shownPoster } from '../services/covers.ts';
import { readingOf, visibleTo } from './books.ts';
import { shownText, shownTitle, translateOne, type Lang } from '../services/titles.ts';
import { saveDetails } from '../services/details.ts';
import { factsOf, marked, mineAmong, personOf, seriesFactsOf } from '../services/filmFacts.ts';
import { booksOfFilm, filmsOfBook } from '../services/adapted.ts';
import { peersByStep } from '../domain/peers.ts';
import { cleanMessage } from '../services/faults.ts';
import { percentile, percentileLabel, scaleState } from '../domain/scale.ts';

const TMDB_LANG: Record<Lang, string> = { ru: 'ru-RU', uz: 'ru-RU', en: 'en-US' }; // узбекских названий мало, ищем русские

export async function workRoutes(app: FastifyInstance, { db, tmdb, books, wiki, fault }: Deps) {
  // Поиск: сначала наш каталог, потом TMDB (фильмы, которых у нас ещё нет).
  app.get('/search', async (req) => {
    const userId = requireUser(req);
    const q = z.object({ q: z.string().min(1).max(200), kind: z.enum(['film', 'series', 'book']).optional() }).parse(req.query);
    const text = q.q.trim().toLowerCase().replace(/[\\%_]/g, '\\$&'); // % и _ ищем как обычные знаки
    const has = (like: string) => sql`(lower(works.original_title) like ${like} or exists (select 1 from work_texts t where t.work_id = works.id and lower(t.title) like ${like}))`;
    const byAuthor = q.kind === 'book' ? sql`or lower(array_to_string(works.directors, ' ')) like ${`%${text}%`}` : sql``;
    // TMDB отвечает долго или не отвечает: своё показываем не позже чем через четыре секунды
    const far = q.kind !== 'book'
      ? Promise.race([q.kind === 'series' ? tmdb.searchTv(q.q, TMDB_LANG[req.lang]) : tmdb.searchMovie(q.q, null, TMDB_LANG[req.lang]), new Promise<never>((_, no) => setTimeout(() => no(new Error('TMDB молчит')), 4_000))]).catch((e) => {
          req.log.warn({ message: cleanMessage(e) }, 'TMDB недоступен — показываем только наш каталог');
          return [];
        })
      : Promise.resolve([]);
    const local = await db
      .select({ id: works.id, tmdbId: works.tmdbId, kind: works.kind, title: shownTitle(req.lang), year: works.year, poster: shownPoster(userId), directors: works.directors })
      .from(works)
      .where(and(visibleTo(userId), sql`(${has(`%${text}%`)} ${byAuthor})`, q.kind ? eq(works.kind, q.kind) : undefined))
      // точное название, потом начало названия, потом известность
      .orderBy(sql`case when ${has(text)} then 0 when ${has(`${text}%`)} then 1 else 2 end`, sql`works.popularity desc nulls last`, works.id)
      .limit(20);

    const known = new Set(local.map((w) => w.tmdbId));
    const external = (await far)
      .map((c) => ({ tmdbId: Number(c.id), title: c.title, year: c.year, poster: c.posterPath ?? null }))
      .filter((c) => !known.has(c.tmdbId))
      .slice(0, 10);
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
    const { tmdbId } = z.object({ tmdbId: z.coerce.number().int().positive().max(2 ** 31 - 1) }).parse(req.params);
    const existing = await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) });
    if (existing) return { id: existing.id };
    const m = (await tmdb.movie(tmdbId).catch((e: unknown) => {
      if (e instanceof Error && e.message.startsWith('TMDB 404')) throw new ApiError(404, 'work', 'Не нашли этот фильм');
      throw e;
    })) as {
      original_title: string; release_date?: string;
    };
    const [w] = await db
      .insert(works)
      .values({
        kind: 'film',
        tmdbId,
        originalTitle: m.original_title,
        year: m.release_date ? Number(m.release_date.slice(0, 4)) : null,
      })
      .onConflictDoNothing()
      .returning({ id: works.id });
    const id = w?.id ?? (await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) }))!.id;
    await saveDetails(db, id, m);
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
      .select({ e: entries, review: reviews.body, spoiler: reviews.spoiler, reviewId: reviews.id })
      .from(entries)
      .leftJoin(reviews, eq(reviews.entryId, entries.id))
      .where(and(eq(entries.userId, userId), eq(entries.workId, id)))
      .orderBy(sql`${entries.watchedOn} desc nulls last`, desc(entries.createdAt));
    const mine = rows.map((r) => ({ ...r.e, review: r.review, spoiler: r.spoiler, reviewId: r.reviewId }));
    const scaleKind: ScaleKind = work.kind === 'book' ? 'book' : 'film';
    const last = mine.find((e) => e.rating2 != null && e.unfinishedAtMin == null);
    const counts = await getScale(db, userId, scaleKind);
    const rating = fromRating2(last?.rating2 ?? null);
    const p = rating != null && scaleState(counts).ready ? percentile(counts, rating) : null;

    // у каждого одна оценка, последняя: пересмотры среднюю не сдвигают
    const all = await db.execute<{ rating2: number | null; liked: boolean }>(sql`
      select (array_agg(e.rating2 order by e.watched_on desc nulls last, e.created_at desc) filter (where e.rating2 is not null))[1] as rating2, bool_or(e.liked) as liked
      from entries e where e.work_id = ${id} and not e.hidden and e.unfinished_at_min is null group by e.user_id`);
    const given = all.rows.flatMap((x) => x.rating2 ?? []);
    const spread = Array.from({ length: 10 }, (_, i) => given.filter((r) => r === i + 1).length);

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
      reading: reading && { status: reading.status, page: reading.page, pages: reading.pages ?? work.pages, ownCover: !!reading.cover, week: reading.week, days: reading.days, felt: reading.felt, next: reading.next, speed: reading.speed, said: reading.said },
      sources: bookSources(work),
      want: status?.status === 'want',
      title: text.title,
      overview: text.overview,
      overviewByAi: text.byAi,
      overviewLang: work.kind !== 'book' ? text.overviewLang : null,
      my: {
        rating,
        percentile: p,
        label: p == null ? null : percentileLabel(p),
        scale: counts, // готова ли шкала, решает scaleState: столбики нужны и до десяти оценок
        ratedEntry: last?.id ?? null, // чью оценку менять, когда двигают шкалу на карточке
        liked: mine.some((e) => e.liked),
        history: mine.map((e) => ({ id: e.id, watchedOn: e.watchedOn, rating: fromRating2(e.rating2), rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema, review: e.review, spoiler: !!e.spoiler, reviewId: e.reviewId, hidden: e.hidden })),
      },
      // пока оценили двое-трое, по средней видно чужую оценку
      community: given.length >= 5
        ? { average: given.reduce((a, b) => a + b, 0) / given.length / 2, watchers: given.length, counts: spread, seen: all.rows.length, likes: all.rows.filter((x) => x.liked).length }
        : { average: null, watchers: 0 },
      more: more.map(({ rating2, ...w }) => ({ ...w, rating: fromRating2(rating2) })),
      attribution: work.tmdbId ? 'Данные TMDB' : null,
    };
  });

  // Подробности карточки приходят отдельно: сам экран TMDB не ждёт
  app.get('/works/:id/facts', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, id), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    if (work.kind === 'book' || !work.tmdbId) return { facts: null };
    const f = await (work.kind === 'series' ? seriesFactsOf : factsOf)(db, tmdb, work.tmdbId, req.lang).catch((e: unknown) => {
      if (e instanceof Error && e.message.startsWith('TMDB 404')) return null; // фильм из TMDB убрали
      req.log.warn(cleanMessage(e));
      throw new ApiError(502, 'tmdb', 'База фильмов не отвечает. Попробуй ещё раз');
    });
    if (!f) return { facts: null };
    const mine = await mineAmong(db, userId, [...f.similar, ...(f.collection?.films ?? [])].map((x) => x.tmdbId), work.kind);
    return { facts: { ...f, similar: marked(f.similar, mine), collection: f.collection && { ...f.collection, films: marked(f.collection.films, mine) } } };
  });

  // Книга фильма и фильмы по книге. Отдельно от карточки: Wikidata бывает медленной, а связь есть не у всех
  app.get('/works/:id/adapted', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, id), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    const none = { books: [], films: [] };
    if (!wiki || work.addedBy) return none; // название своей книги наружу не отдаём
    try {
      if (work.kind === 'film' && work.tmdbId) return { ...none, books: await booksOfFilm({ db, wiki, books }, userId, work.tmdbId, req.lang) };
      if (work.kind !== 'book') return none;
      const films = await filmsOfBook({ db, wiki, tmdb }, work, req.lang);
      return { ...none, films: marked(films, await mineAmong(db, userId, films.map((f) => f.tmdbId))) };
    } catch (e) {
      // карточка полная и без этого: человеку не говорим, автор увидит в /faults
      req.log.warn(cleanMessage(e));
      await fault?.({ side: 'source', where: 'adapted', error: e });
      return none;
    }
  });

  // Страница человека: все его фильмы и сколько из них ты видел
  app.get('/persons/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.coerce.number().int().positive().max(2 ** 31 - 1) }).parse(req.params);
    const p = await personOf(db, tmdb, id, req.lang).catch((e: unknown) => {
      if (e instanceof Error && e.message.startsWith('TMDB 404')) throw new ApiError(404, 'person', 'Не нашли этого человека');
      req.log.warn(cleanMessage(e));
      throw new ApiError(502, 'tmdb', 'База фильмов не отвечает. Попробуй ещё раз');
    });
    const mine = await mineAmong(db, userId, p.jobs.flatMap((j) => j.films.map((f) => f.tmdbId)));
    return { ...p, jobs: p.jobs.map((j) => ({ ...j, films: marked(j.films, mine) })) };
  });

  // «Наравне с…»: по ряду фильмов на каждый шаг шкалы.
  app.get('/works/:id/peers', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, id), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    return { steps: peersByStep(work, await lastRated(db, userId, work.kind === 'book' ? 'book' : 'film', req.lang)) };
  });
}
