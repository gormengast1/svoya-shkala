import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { userWorks, works } from '../db/schema.ts';
import { visibleTo } from './books.ts';
import { markUsed, USED } from '../services/stats.ts';
import { shownTitle } from '../services/titles.ts';

// «Хочу»: фильмы, которые человек собирается посмотреть. Книги на своей полке (books.ts). Свежие сверху.
export async function wantRoutes(app: FastifyInstance, { db }: Deps) {
  app.get('/me/want', async (req) => {
    const userId = requireUser(req);
    const rows = await db
      .select({ id: works.id, kind: works.kind, title: shownTitle(req.lang), year: works.year, poster: works.posterPath, runtime: works.runtimeMin, directors: works.directors, genres: works.genres, addedAt: userWorks.updatedAt })
      .from(userWorks)
      .innerJoin(works, eq(works.id, userWorks.workId))
      .where(and(eq(userWorks.userId, userId), eq(userWorks.status, 'want'), eq(works.kind, 'film')))
      .orderBy(desc(userWorks.updatedAt))
      .limit(5000);
    return { items: rows };
  });

  // Счёт для автора: каким выбором пользуются. Какой фильм выпал, не пишем
  app.post('/me/used', async (req) => {
    const userId = requireUser(req);
    await markUsed(db, userId, z.object({ what: z.enum(USED) }).parse(req.body).what);
    return { ok: true };
  });

  app.put('/me/want/:workId', async (req) => {
    const userId = requireUser(req);
    const { workId } = z.object({ workId: z.string().uuid() }).parse(req.params);
    const work = await db.query.works.findFirst({ where: and(eq(works.id, workId), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    await db
      .insert(userWorks)
      .values({ userId, workId, status: 'want' })
      .onConflictDoUpdate({ target: [userWorks.userId, userWorks.workId], set: { status: 'want', updatedAt: new Date() } });
    return { ok: true };
  });

  app.delete('/me/want/:workId', async (req) => {
    const userId = requireUser(req);
    const { workId } = z.object({ workId: z.string().uuid() }).parse(req.params);
    await db
      .delete(userWorks)
      .where(and(eq(userWorks.userId, userId), eq(userWorks.workId, workId), eq(userWorks.status, 'want')));
    return { ok: true };
  });
}
