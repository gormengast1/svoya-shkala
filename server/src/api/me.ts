import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { users } from '../db/schema.ts';
import { DEFAULT_PRIVACY } from '../domain/privacy.ts';
import { getScale } from '../services/scaleStore.ts';
import { mean, scaleState } from '../domain/scale.ts';

const vis = z.enum(['all', 'followers', 'me']);

export async function meRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  app.get('/me', async (req) => {
    const userId = requireUser(req);
    const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!u || u.deletedAt) throw new ApiError(404, 'user', 'Аккаунт удалён');
    return { ...u, privacy: { ...DEFAULT_PRIVACY, ...(u.privacy ?? {}) } };
  });

  app.patch('/me/settings', async (req) => {
    const userId = requireUser(req);
    const b = z
      .object({
        name: z.string().min(1).max(64).optional(),
        lang: z.enum(['ru', 'uz-latn', 'uz-cyrl', 'en']).optional(),
        timezone: z.string().max(64).optional(),
        city: z.string().max(64).optional(),
        notificationGroups: z
          .object({ social: z.boolean(), events: z.boolean(), people: z.boolean(), works: z.boolean() })
          .optional(),
      })
      .parse(req.body);
    if (!Object.keys(b).length) return { ok: true };
    await db.update(users).set(b).where(eq(users.id, userId));
    // фильмам, добавленным раньше, нужны названия на новом языке
    if (b.lang && b.lang !== 'ru') await jobs.send('catalog.translate', { userId }, { singletonKey: userId });
    return { ok: true };
  });

  app.patch('/me/privacy', async (req) => {
    const userId = requireUser(req);
    const b = z
      .object({
        diary: vis, ratings: vis, reviews: vis, lists: vis, want: vis, progress: vis, recap: vis, going: vis,
      })
      .partial()
      .parse(req.body);
    const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
    await db.update(users).set({ privacy: { ...DEFAULT_PRIVACY, ...(u?.privacy ?? {}), ...b } }).where(eq(users.id, userId));
    return { ok: true };
  });

  app.get('/me/scale', async (req) => {
    const userId = requireUser(req);
    const { kind } = z.object({ kind: z.enum(['film', 'book']).default('film') }).parse(req.query);
    const counts = await getScale(db, userId, kind);
    return { counts, state: scaleState(counts), mean: mean(counts) };
  });

  // Экспорт: ZIP со всеми данными придёт файлом в бот.
  app.post('/me/export', async (req) => {
    const userId = requireUser(req);
    await jobs.send('account.export', { userId });
    return { ok: true, message: 'Соберём файл и пришлём в бот' };
  });

  // Удаление: аккаунт сразу невидим, через 30 дней стирается совсем.
  app.delete('/me', async (req) => {
    const userId = requireUser(req);
    await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, userId));
    await jobs.send('account.purge', { userId }, { startAfter: 30 * 24 * 3600 });
    return { ok: true, message: 'Аккаунт скрыт. Через 30 дней данные сотрутся совсем' };
  });
}
