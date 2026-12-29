import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, between, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { visibleTo } from './books.ts';
import { shownPoster } from '../services/covers.ts';
import { entries, reviews, userWorks, works } from '../db/schema.ts';
import { recomputeScale, toRating2, fromRating2, type ScaleKind } from '../services/scaleStore.ts';
import { shownTitle } from '../services/titles.ts';
import { toss } from '../services/trash.ts';
import { percentile, percentileLabel, scaleState, stepIndex } from '../domain/scale.ts';

const rating = z.number().refine((r) => {
  try {
    stepIndex(r);
    return true;
  } catch {
    return false;
  }
}, 'Оценка от 0,5 до 5 с шагом 0,5');

// день на телефоне может наступить раньше, чем у сервера: в Ташкенте на пять часов
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

const entryBody = z.object({
  workId: z.string().uuid(),
  watchedOn: z.iso.date().refine((d) => d >= '1895-01-01' && d <= tomorrow(), 'Этот день ещё не наступил').nullable().optional(),
  rating: rating.nullable().optional(),
  rewatch: z.boolean().optional(),
  liked: z.boolean().optional(),
  inCinema: z.boolean().optional(),
  unfinishedAtMin: z.number().int().min(0).max(1500).nullable().optional(),
  festival: z.string().max(120).nullable().optional(),
  hidden: z.boolean().optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  review: z.object({ body: z.string().min(1).max(20_000), spoiler: z.boolean().default(false), draft: z.boolean().default(false) }).optional(),
  clientId: z.string().max(64).optional(), // повторная отправка после обрыва связи не создаёт дубль
});

const PER_DAY = 500; // записей в день руками: больше человеку не нужно, а базе места жалко

const scaleKindOf = (kind: string): ScaleKind => (kind === 'book' ? 'book' : 'film');

export async function entryRoutes(app: FastifyInstance, { db }: Deps) {
  // «Записать»: создаёт запись, пересчитывает шкалу и сразу отдаёт место оценки на кривой.
  app.post('/entries', async (req, reply) => {
    const userId = requireUser(req);
    const b = entryBody.parse(req.body);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, b.workId), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');

    // Нельзя отметить до премьеры, кроме фестиваля или предпоказа.
    if (work.releaseDate && work.releaseDate > new Date().toISOString().slice(0, 10) && !b.festival) {
      throw new ApiError(400, 'not-released', 'Ещё не вышло. Если смотрел на фестивале, отметь фестиваль');
    }
    // Рецензия живёт только внутри записи: без отметки «смотрел» её не написать.
    if (b.clientId) {
      const dup = await db.query.entries.findFirst({ where: and(eq(entries.userId, userId), eq(entries.clientId, b.clientId)) });
      if (dup) return reply.status(200).send({ id: dup.id, duplicate: true });
    }

    const fresh = await db.$count(entries, and(eq(entries.userId, userId), eq(entries.source, 'manual'), gt(entries.createdAt, new Date(Date.now() - 86_400_000))));
    if (fresh >= PER_DAY) throw new ApiError(429, 'too-many', 'На сегодня записей хватит, продолжи завтра');

    const id = await db.transaction(async (tx) => {
      const [e] = await tx
        .insert(entries)
        .values({
          userId,
          workId: b.workId,
          // null — «смотрел, не помню когда»; без поля — сегодня
          watchedOn: b.watchedOn === undefined ? new Date().toISOString().slice(0, 10) : b.watchedOn,
          rating2: b.rating == null ? null : toRating2(b.rating),
          rewatch: b.rewatch ?? false,
          liked: b.liked ?? false,
          inCinema: b.inCinema ?? false,
          unfinishedAtMin: b.unfinishedAtMin ?? null,
          festival: b.festival ?? null,
          hidden: b.hidden ?? (b.unfinishedAtMin != null), // «не досмотрел» видно только мне
          tags: b.tags,
          clientId: b.clientId,
        })
        .returning({ id: entries.id });
      // дочитал: книга сама переходит в прочитанные
      if (work.kind === 'book') {
        await tx
          .insert(userWorks)
          .values({ userId, workId: b.workId, status: 'done' })
          .onConflictDoUpdate({ target: [userWorks.userId, userWorks.workId], set: { status: 'done', updatedAt: new Date() } });
      }
      // сериал записали целиком: он досмотрен. Где идёт счёт по сериям, статус ведут они (api/series.ts):
      // оценка посреди сезона не должна убирать сериал из «Дальше смотреть»
      if (work.kind === 'series' && b.unfinishedAtMin == null) {
        await tx.insert(userWorks).values({ userId, workId: b.workId, status: 'done' })
          .onConflictDoUpdate({ target: [userWorks.userId, userWorks.workId], set: { status: 'done', updatedAt: new Date() }, setWhere: eq(userWorks.status, 'want') });
      }
      if (b.review && e) await tx.insert(reviews).values({ entryId: e.id, ...b.review });
      return e!.id;
    });

    const counts = await recomputeScale(db, userId, scaleKindOf(work.kind));
    const state = scaleState(counts);
    const p = b.rating != null && state.ready && b.unfinishedAtMin == null ? percentile(counts, b.rating) : null;
    return reply.status(201).send({
      id,
      scale: state,
      percentile: p,
      label: p == null ? null : percentileLabel(p),
    });
  });

  app.patch('/entries/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { rating: r, ...rest } = entryBody.partial().omit({ workId: true, clientId: true, review: true }).parse(req.body);
    const [e] = await db
      .update(entries)
      .set({
        ...rest,
        rating2: r === undefined ? undefined : r === null ? null : toRating2(r),
      })
      .where(and(eq(entries.id, id), eq(entries.userId, userId)))
      .returning();
    if (!e) throw new ApiError(404, 'entry', 'Запись не найдена');
    const work = await db.query.works.findFirst({ where: eq(works.id, e.workId) });
    await recomputeScale(db, userId, scaleKindOf(work?.kind ?? 'film'));
    return { ok: true };
  });

  // Рецензию можно написать и поправить когда угодно, не только в момент записи
  app.put('/entries/:id/review', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = z.object({ body: z.string().trim().min(1).max(20_000), spoiler: z.boolean().default(false) }).parse(req.body);
    const mine = await db.query.entries.findFirst({ where: and(eq(entries.id, id), eq(entries.userId, userId)) });
    if (!mine) throw new ApiError(404, 'entry', 'Запись не найдена');
    // убранная по жалобе остаётся убранной: правка не должна возвращать её другим
    const [r] = await db.insert(reviews).values({ entryId: id, ...b }).onConflictDoUpdate({ target: reviews.entryId, set: { ...b, updatedAt: new Date() } }).returning({ id: reviews.id });
    return { id: r!.id };
  });

  app.delete('/entries/:id/review', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return db.transaction(async (tx) => {
      const [r] = (await tx.execute<{ work: string; review: object }>(sql`select e.work_id as work, to_jsonb(r) as review from reviews r join entries e on e.id = r.entry_id where e.id = ${id} and e.user_id = ${userId}`)).rows;
      if (!r) return { ok: true, trash: null };
      await tx.delete(reviews).where(eq(reviews.entryId, id));
      return { ok: true, trash: await toss(tx, userId, 'review', r.work, { review: r.review }) };
    });
  });

  app.delete('/entries/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    // forget — отменили только что сделанную запись: в «Недавно удалённом» ей делать нечего
    const { forget } = z.object({ forget: z.string().optional() }).parse(req.query);
    const gone = await db.transaction(async (tx) => {
      const [was] = (await tx.execute<{ entry: object; review: object | null }>(sql`select to_jsonb(e) as entry, (select to_jsonb(r) from reviews r where r.entry_id = e.id) as review from entries e where e.id = ${id} and e.user_id = ${userId}`)).rows;
      const [e] = await tx.delete(entries).where(and(eq(entries.id, id), eq(entries.userId, userId))).returning();
      if (!e || !was) throw new ApiError(404, 'entry', 'Запись не найдена');
      const work = await tx.query.works.findFirst({ where: eq(works.id, e.workId) });
      let undone: unknown[] = [];
      // «Отменить» после «Дочитал» возвращает книгу туда, где она была
      if (work?.kind === 'book' && !(await tx.$count(entries, and(eq(entries.userId, userId), eq(entries.workId, e.workId))))) {
        undone = await tx
          .update(userWorks)
          .set({ status: sql`(case when coalesce(${userWorks.progress}, 0) > 0 then 'in_progress' else 'want' end)::user_work_status` })
          .where(and(eq(userWorks.userId, userId), eq(userWorks.workId, e.workId), eq(userWorks.status, 'done')))
          .returning({ id: userWorks.workId });
      }
      if (work?.kind === 'series' && !(await tx.$count(entries, and(eq(entries.userId, userId), eq(entries.workId, e.workId))))) {
        // «досмотрел» держалось только на этой записи: ни одной серии не отмечено
        undone = await tx.update(userWorks).set({ status: 'want' })
          .where(and(eq(userWorks.userId, userId), eq(userWorks.workId, e.workId), eq(userWorks.status, 'done'), sql`not exists (select 1 from episode_marks m join episodes s on s.id = m.episode_id where m.user_id = ${userId} and s.work_id = ${e.workId})`))
          .returning({ id: userWorks.workId });
      }
      return { kind: work?.kind ?? 'film', trash: forget ? null : await toss(tx, userId, 'entry', e.workId, { ...was, done: undone.length > 0 }) };
    });
    await recomputeScale(db, userId, scaleKindOf(gone.kind));
    return { ok: true, trash: gone.trash };
  });

  // Дневник: просмотры с датой, новые сверху. «Смотрел, не помню когда» живёт в сетке фильмов.
  // Курсор — смещение: записи с одной датой нельзя упорядочить по времени создания при импорте.
  app.get('/me/diary', async (req) => {
    const userId = requireUser(req);
    const q = z
      .object({
        offset: z.coerce.number().int().min(0).default(0),
        limit: z.coerce.number().int().min(1).max(1000).default(30),
        year: z.coerce.number().int().min(1900).max(2100).optional(), // лента и календарь берут год целиком
      })
      .parse(req.query);
    const dated = and(
      eq(entries.userId, userId),
      isNotNull(entries.watchedOn),
      q.year ? between(entries.watchedOn, `${q.year}-01-01`, `${q.year}-12-31`) : undefined,
    );
    const rows = await db
      .select({ e: entries, title: shownTitle(req.lang), kind: works.kind, year: works.year, poster: shownPoster(userId), directors: works.directors, reviewId: reviews.id })
      .from(entries)
      .innerJoin(works, eq(works.id, entries.workId))
      .leftJoin(reviews, eq(reviews.entryId, entries.id))
      .where(dated)
      .orderBy(desc(entries.watchedOn), desc(entries.createdAt))
      .limit(q.limit)
      .offset(q.offset);
    const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(entries).where(dated);
    return {
      items: rows.map((r) => ({
        ...r.e, rating: fromRating2(r.e.rating2), title: r.title, kind: r.kind, year: r.year, poster: r.poster, directors: r.directors, hasReview: r.reviewId != null,
      })),
      total: count?.n ?? 0,
      next: rows.length === q.limit ? q.offset + q.limit : null,
    };
  });
}
