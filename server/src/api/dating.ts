import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { datingProfiles, entries, photoShares, swipes, users } from '../db/schema.ts';
import { MATCH_MIN_RATINGS, type MatchResult } from '../domain/match.ts';
import { buildCard, chatOpener } from '../domain/datingCard.ts';
import { datingVisible } from '../domain/privacy.ts';
import { loadCardSource, type ProfileRow } from '../services/datingCards.ts';
import type { Db } from '../db/client.ts';

const DAILY_CARDS = 12;

async function storedMatch(db: Db, x: string, y: string): Promise<Pick<MatchResult, 'score' | 'reasons'> | null> {
  const r = await db.execute<{ score: number; reasons: MatchResult['reasons'] }>(sql`
    select score, reasons from match_scores where (a = ${x} and b = ${y}) or (a = ${y} and b = ${x}) limit 1`);
  return r.rows[0] ?? null;
}

async function isMutual(db: Db, x: string, y: string): Promise<boolean> {
  const r = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from swipes
    where interested and ((from_id = ${x} and to_id = ${y}) or (from_id = ${y} and to_id = ${x}))`);
  return r.rows[0]?.n === 2;
}

export async function datingRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  // Анкета: вход после 30 оценок, показ другим — после проверки админом.
  app.put('/dating/profile', async (req) => {
    const userId = requireUser(req);
    const b = z
      .object({
        enabled: z.boolean(),
        lookingFor: z.array(z.enum(['friends', 'book-club', 'relationship', 'talk'])).min(1),
        phrase: z.string().max(60).optional(),
        about: z.string().trim().max(300).optional(),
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

  // Лента анкет: карточка как в ролике, без имени и фото.
  app.get('/dating/cards', async (req) => {
    const userId = requireUser(req);
    // ?event=… — только те, кто идёт на этот показ («Идёте вместе?»), и только если иду я сам
    const { event } = z.object({ event: z.string().uuid().optional() }).parse(req.query);
    const me = await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, userId) });
    if (!me?.enabled) throw new ApiError(403, 'no-profile', 'Сначала заполните анкету');
    if (!me.approved) throw new ApiError(403, 'moderation', 'Анкету ещё проверяют');
    const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(swipes)
      .where(and(eq(swipes.fromId, userId), gte(swipes.at, since)));
    const left = Math.max(0, DAILY_CARDS - n);
    if (!left) return { cards: [], left: 0 };

    const rows = await db.execute<{ user_id: string; phrase: string | null; about: string | null; birth_year: number | null; hide_age: boolean; district: string | null; hide_district: boolean; looking_for: string[] | null }>(sql`
      select p.user_id, p.phrase, p.about, p.birth_year, p.hide_age, p.district, p.hide_district, p.looking_for
      from dating_profiles p join users u on u.id = p.user_id
      left join match_scores m on (m.a = ${userId} and m.b = p.user_id) or (m.b = ${userId} and m.a = p.user_id)
      where p.enabled and p.approved and not p.paused and p.user_id <> ${userId} and u.deleted_at is null
        and not exists (select 1 from swipes s where s.from_id = ${userId} and s.to_id = p.user_id)
        and (not p.only_same_event or exists (
          select 1 from event_rsvps a join event_rsvps b on a.event_id = b.event_id
          where a.user_id = ${userId} and b.user_id = p.user_id and a.status = 'going' and b.status = 'going'))
        and (${event ?? null}::uuid is null or (
          exists (select 1 from event_rsvps r where r.event_id = ${event ?? null}::uuid and r.user_id = p.user_id and r.status = 'going')
          and exists (select 1 from event_rsvps r where r.event_id = ${event ?? null}::uuid and r.user_id = ${userId} and r.status = 'going')))
        and not exists (select 1 from blocks b where (b.blocker_id = ${userId} and b.blocked_id = p.user_id)
                                              or (b.blocker_id = p.user_id and b.blocked_id = ${userId}))
      order by m.score desc nulls last, random()
      limit ${left}`);

    const now = new Date();
    const cards = [];
    for (const r of rows.rows) {
      const p: ProfileRow = { userId: r.user_id, phrase: r.phrase, about: r.about, birthYear: r.birth_year, hideAge: r.hide_age, district: r.district, hideDistrict: r.hide_district, lookingFor: r.looking_for };
      cards.push(buildCard(await loadCardSource(db, p, u?.lang ?? 'ru', await storedMatch(db, userId, p.userId)), now));
    }
    return { cards, left };
  });

  // Экран мэтча и начало чата: имя открыто, фото — только если человек сам его показал.
  app.get('/dating/matches/:otherId', async (req) => {
    const userId = requireUser(req);
    const { otherId } = z.object({ otherId: z.string().uuid() }).parse(req.params);
    if (!(await isMutual(db, userId, otherId))) throw new ApiError(404, 'not-mutual', 'Анкета недоступна');
    const blocked = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from blocks
      where (blocker_id = ${userId} and blocked_id = ${otherId}) or (blocker_id = ${otherId} and blocked_id = ${userId})`);
    if (blocked.rows[0]?.n) return { available: false };

    const other = await db.query.users.findFirst({ where: eq(users.id, otherId) });
    const p = await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, otherId) });
    const theirShare = await db.query.photoShares.findFirst({ where: and(eq(photoShares.ownerId, otherId), eq(photoShares.viewerId, userId)) });
    const myShare = await db.query.photoShares.findFirst({ where: and(eq(photoShares.ownerId, userId), eq(photoShares.viewerId, otherId)) });
    const seen = datingVisible(theirShare ? 'photo-shared' : 'mutual', { age: p?.hideAge ?? true, district: p?.hideDistrict ?? true });
    const match = await storedMatch(db, userId, otherId);
    const opener = chatOpener(match?.reasons ?? []);
    let openerWork: { title: string; myRating: number | null; theirRating: number | null } | null = null;
    if (opener.kind === 'both-loved') {
      const me = await db.query.users.findFirst({ where: eq(users.id, userId) });
      const r = await db.execute<{ title: string; mine: number | null; theirs: number | null }>(sql`
        select coalesce((select t.title from work_texts t where t.work_id = w.id and t.lang = ${me?.lang ?? 'ru'}), w.original_title) as title,
          (select max(rating2) from entries where user_id = ${userId} and work_id = w.id) as mine,
          (select max(rating2) from entries where user_id = ${otherId} and work_id = w.id and not hidden) as theirs
        from works w where w.id = ${opener.workId}`);
      const x = r.rows[0];
      if (x) openerWork = { title: x.title, myRating: x.mine == null ? null : x.mine / 2, theirRating: x.theirs == null ? null : x.theirs / 2 };
    }
    return {
      available: true,
      name: other?.name ?? null,
      photoUrl: seen.photo ? (other?.photoUrl ?? null) : null,
      iSharedPhoto: Boolean(myShare),
      compatibility: match ? Math.round(match.score * 100) : null,
      opener,
      openerWork,
    };
  });
}
