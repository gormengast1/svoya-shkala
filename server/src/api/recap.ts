import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { entries, users, works } from '../db/schema.ts';
import { fromRating2 } from '../services/scaleStore.ts';
import { shownTitle } from '../services/titles.ts';
import { buildRecap } from '../domain/recap.ts';

const PICTURE_BYTES = 3 * 1024 * 1024; // запрос больше 4,5 МБ Vercel не примет

// «Итоги года»: только фильмы, «не досмотрел» не считается.
export async function recapRoutes(app: FastifyInstance, { db, jobs, sendPicture }: Deps) {
  app.get('/me/year', async (req) => {
    const userId = requireUser(req);
    const now = new Date().toISOString().slice(0, 10);
    const { year, today } = z
      .object({
        year: z.coerce.number().int().min(1900).max(2100).default(Number(now.slice(0, 4))),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(now), // день на телефоне: в Ташкенте он наступает раньше
      })
      .parse(req.query);
    // Прошлые годы нужны для сравнения, но название, актёров и слова берём только у этого
    const mine = sql`${entries.watchedOn} between ${`${year}-01-01`} and ${`${year}-12-31`}`;
    const only = <T>(x: unknown) => sql<T | null>`case when ${mine} then ${x} end`;
    const rows = await db
      .select({
        workId: works.id, tmdbId: works.tmdbId, title: only<string>(shownTitle(req.lang)), poster: only<string>(works.posterPath),
        watchedOn: entries.watchedOn, rating2: entries.rating2, rewatch: entries.rewatch, liked: entries.liked, inCinema: entries.inCinema,
        runtimeMin: works.runtimeMin, genres: works.genres, countries: works.countries, released: works.year, directors: works.directors,
        actors: only<string[]>(works.actors), keywords: only<string[]>(works.keywords), vote: only<number>(works.vote), votes: only<number>(works.votes),
      })
      .from(entries)
      .innerJoin(works, eq(works.id, entries.workId))
      .where(and(eq(entries.userId, userId), eq(works.kind, 'film'), isNull(entries.unfinishedAtMin)))
      .orderBy(entries.createdAt);
    const recap = buildRecap(
      year,
      // фильма нет в TMDB: подробностей ждать неоткуда
      rows.map(({ rating2, tmdbId, title, ...r }) => ({ ...r, title: title ?? '', rating: fromRating2(rating2), keywords: r.keywords ?? (tmdbId ? null : []) })),
      today,
    );
    if (recap.waiting) await jobs.send('catalog.year', { userId, year }, { singletonKey: `${userId}:${year}` });
    return recap;
  });

  // Картинку года рисует телефон, бот присылает её человеку в чат. У нас она не хранится.
  app.post('/me/year/picture', async (req) => {
    const userId = requireUser(req);
    const data = await (await req.file())?.toBuffer();
    if (!data?.length || data.length > PICTURE_BYTES || !(data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)) {
      throw new ApiError(400, 'picture', 'Картинка не получилась. Попробуй ещё раз');
    }
    const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!u || !sendPicture || !(await sendPicture(u.tgId, data, req.lang))) {
      throw new ApiError(409, 'bot', 'Бот не может тебе написать. Открой чат с ботом, нажми «Запустить» и попробуй ещё раз');
    }
    return { ok: true };
  });
}
