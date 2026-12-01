import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { datingProfiles, entries, photoShares, swipes } from '../db/schema.ts';
import { MATCH_MIN_RATINGS } from '../domain/match.ts';

const DAILY_CARDS = 12;

export async function datingRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  // Анкета: вход после 30 оценок, показ другим — после проверки админом.
  app.put('/dating/profile', async (req) => {
    const userId = requireUser(req);
    const b = z
      .object({
        enabled: z.boolean(),
        lookingFor: z.array(z.enum(['friends', 'book-club', 'relationship', 'talk'])).min(1),
        phrase: z.string().max(60).optional(),
        birthYear: z.number().int().min(1940),
        district: z.string().max(60).optional(),
        hideAge: z.boolean().default(false),
        hideDistrict: z.boolean().default(false),
        paused: z.boolean().default(false),
        onlySameEvent: z.boolean().default(false),
      })
      .parse(req.body);
    if (new Date().getUTCFullYear() - b.birthYear < 18) throw new ApiError(403, 'age', 'Знакомства — только с 18 лет');
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(entries)
      .where(and(eq(entries.userId, userId), sql`${entries.rating2} is not null`));
    if (n < MATCH_MIN_RATINGS) {
      throw new ApiError(403, 'few-ratings', `Знакомства откроются после ${MATCH_MIN_RATINGS} оценок. Осталось ${MATCH_MIN_RATINGS - n}`);
    }
    await db
      .insert(datingProfiles)
      .values({ userId, ...b, approved: false })
      .onConflictDoUpdate({ target: datingProfiles.userId, set: { ...b, approved: false } });
    if (b.enabled) await jobs.send('moderation.dating-profile', { userId });
    return { ok: true, message: 'Анкету проверим в течение суток' };
  });

  app.post('/dating/swipes', async (req) => {
    const userId = requireUser(req);
    const { toId, interested } = z.object({ toId: z.string().uuid(), interested: z.boolean() }).parse(req.body);
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(swipes)
      .where(and(eq(swipes.fromId, userId), gte(swipes.at, since)));
    if (n >= DAILY_CARDS) throw new ApiError(429, 'daily-limit', 'На сегодня анкеты закончились, новые будут завтра');
    await db.insert(swipes).values({ fromId: userId, toId, interested }).onConflictDoNothing();

    // «Дальше» — тихо. Взаимное «Интересно» открывает имя и билет на общий показ.
    if (!interested) return { mutual: false };
    const back = await db.query.swipes.findFirst({ where: and(eq(swipes.fromId, toId), eq(swipes.toId, userId), eq(swipes.interested, true)) });
    if (back) await jobs.send('dating.mutual', { a: userId, b: toId });
    return { mutual: Boolean(back) };
  });

  // Фото не открывается само: каждый решает, показать ли своё.
  app.post('/dating/photo-share', async (req) => {
    const userId = requireUser(req);
    const { viewerId } = z.object({ viewerId: z.string().uuid() }).parse(req.body);
    const mutual = await db.query.swipes.findFirst({
      where: and(eq(swipes.fromId, viewerId), eq(swipes.toId, userId), eq(swipes.interested, true)),
    });
    const mine = await db.query.swipes.findFirst({
      where: and(eq(swipes.fromId, userId), eq(swipes.toId, viewerId), eq(swipes.interested, true)),
    });
    if (!mutual || !mine) throw new ApiError(403, 'not-mutual', 'Фото можно показать после взаимного «Интересно»');
    await db.insert(photoShares).values({ ownerId: userId, viewerId }).onConflictDoNothing();
    return { ok: true };
  });
}
