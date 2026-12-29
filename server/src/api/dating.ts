import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, eq, gt, gte, or, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { blocks, datingProfiles, entries, photoShares, reports, swipes, users, works } from '../db/schema.ts';
import { computeMatch, MATCH_MIN_RATINGS, type RatedWork } from '../domain/match.ts';
import { datingVisible } from '../domain/privacy.ts';
import { countsFrom, percentile } from '../domain/scale.ts';
import { cleanMessage } from '../services/faults.ts';
import { langOf, shownTitle } from '../services/titles.ts';

const DAILY_CARDS = 12;
const LOOK_AT = 300; // стольких сравниваем за раз
export const ADULT = 18;
const GOALS = ['friends', 'book-club', 'relationship', 'talk'] as const;
const GOAL_RU: Record<string, string> = { friends: 'друзей', 'book-club': 'книжный клуб', relationship: 'отношения', talk: 'поговорить о кино' };
// Год рождения без дня: восемнадцать точно есть только на следующий год
export const oldEnough = (birthYear: number, now = new Date()) => now.getUTCFullYear() - birthYear > ADULT;

// Знакомства 18+. Анкету пускает автор в боте. Сначала вкус: на карточке ни имени, ни фото
export async function datingRoutes(app: FastifyInstance, { db, bot }: Deps) {
  const dayAgo = () => new Date(Date.now() - 86_400_000);
  const ratedFilms = (userId: string) => db.execute<{ id: string; rating2: number }>(sql`
    select distinct on (e.work_id) e.work_id as id, e.rating2 from entries e join works w on w.id = e.work_id
    where e.user_id = ${userId} and w.kind = 'film' and e.rating2 is not null and not e.hidden and e.unfinished_at_min is null order by e.work_id, e.watched_on desc nulls last, e.created_at desc`);
  const rated = async (userId: string) => {
    const rows = (await ratedFilms(userId)).rows.map((r) => ({ workId: r.id, rating: r.rating2 / 2 }));
    const counts = countsFrom(rows.map((r) => r.rating));
    return { counts, films: rows.map((r): RatedWork => ({ ...r, percentile: percentile(counts, r.rating) })) };
  };
  const enough = async (userId: string) => Math.max(0, MATCH_MIN_RATINGS - (await ratedFilms(userId)).rows.length);

  // d — анкета, u — человек. Кого вообще можно показать: проверен, не на паузе, не закрыт, никто никого не заблокировал
  const visible = (me: string) => sql`(d.approved and d.enabled and not d.paused and d.birth_year is not null and u.deleted_at is null and u.muted_at is null and u.id <> ${me}
    and not exists (select 1 from blocks b where (b.blocker_id = ${me} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${me})))`;
  const common = (me: string) => sql`(select v.id from events v join event_rsvps r1 on r1.event_id = v.id and r1.user_id = ${me} and r1.status in ('want', 'going')
    join event_rsvps r2 on r2.event_id = v.id and r2.user_id = u.id and r2.status in ('want', 'going') where v.status = 'published' and v.starts_at > now() order by v.starts_at limit 1)`;

  async function mine(req: FastifyRequest) {
    const me = requireUser(req);
    const u = await db.query.users.findFirst({ where: eq(users.id, me) });
    if (!u || u.deletedAt || u.mutedAt) throw new ApiError(403, 'muted', 'Профиль закрыт из-за жалоб. Напиши автору приложения, если это ошибка');
    const p = await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, me) });
    return { me, u, p: p ?? null };
  }
  async function active(req: FastifyRequest) {
    const x = await mine(req);
    if (!x.p?.approved || !x.p.enabled) throw new ApiError(403, 'not-approved', 'Сначала анкету должны проверить');
    return { ...x, p: x.p };
  }
  const used = (me: string) => db.$count(swipes, and(eq(swipes.fromId, me), gte(swipes.at, dayAgo())));

  app.get('/dating', async (req) => {
    const { me, p } = await mine(req);
    return {
      need: await enough(me),
      status: !p?.enabled ? 'none' as const : p.approved ? (p.paused ? 'paused' as const : 'on' as const) : p.reviewedAt ? 'rejected' as const : 'pending' as const,
      left: Math.max(0, DAILY_CARDS - (await used(me))),
      profile: p && { lookingFor: p.lookingFor ?? [], phrase: p.phrase, birthYear: p.birthYear, district: p.district, hideAge: p.hideAge, hideDistrict: p.hideDistrict, onlySameEvent: p.onlySameEvent, paused: p.paused },
    };
  });

  app.put('/dating/profile', async (req) => {
    const { me, u, p } = await mine(req);
    const b = z.object({
      lookingFor: z.array(z.enum(GOALS)).min(1).max(4).transform((x) => [...new Set(x)]),
      phrase: z.string().trim().max(120).nullish().transform((s) => s || null),
      birthYear: z.number().int().min(1920).max(2100),
      district: z.string().trim().max(60).nullish().transform((s) => s || null),
      hideAge: z.boolean().default(false),
      hideDistrict: z.boolean().default(false),
      onlySameEvent: z.boolean().default(false),
      paused: z.boolean().default(false),
    }).parse(req.body);
    if (!oldEnough(b.birthYear)) throw new ApiError(403, 'age', 'Знакомства только с 18 лет');
    if (await enough(me)) throw new ApiError(403, 'few-ratings', 'Сначала поставь 30 оценок фильмам: по ним подбираем людей');
    // Скрыть поле или поставить паузу можно без проверки, новый текст и возраст смотрит автор
    const same = !!p?.enabled && p.phrase === b.phrase && p.district === b.district && p.birthYear === b.birthYear && [...(p.lookingFor ?? [])].sort().join() === [...b.lookingFor].sort().join();
    if (same && (p.approved || !p.reviewedAt)) {
      await db.update(datingProfiles).set(b).where(eq(datingProfiles.userId, me));
      return { ok: true };
    }
    if (p?.askedAt && p.reviewedAt && !p.approved && p.askedAt > new Date(Date.now() - 3_600_000)) throw new ApiError(429, 'too-many', 'Отправить анкету ещё раз можно через час');
    const set = { ...b, enabled: true, approved: false, reviewedAt: null, askedAt: new Date() };
    await db.insert(datingProfiles).values({ userId: me, ...set }).onConflictDoUpdate({ target: datingProfiles.userId, set });
    await bot?.ask('date', me, set.askedAt, `Анкета в знакомства: ${u.name}${u.handle ? `, @${u.handle} в Кинокубрике` : ''}\nГод рождения: ${b.birthYear}${b.district ? `\nРайон: ${b.district}` : ''}\nИщет: ${b.lookingFor.map((g) => GOAL_RU[g]).join(', ')}\n\n${b.phrase ?? 'Без текста'}`)
      .catch((e) => req.log.warn(cleanMessage(e)));
    return { ok: true };
  });

  // Уйти из знакомств: анкета, ответы и открытое другим стираются сразу
  app.delete('/dating/profile', async (req) => {
    const me = requireUser(req);
    await db.transaction(async (tx) => {
      await tx.delete(datingProfiles).where(eq(datingProfiles.userId, me));
      await tx.delete(swipes).where(or(eq(swipes.fromId, me), eq(swipes.toId, me)));
      await tx.delete(photoShares).where(or(eq(photoShares.ownerId, me), eq(photoShares.viewerId, me)));
    });
    return { ok: true };
  });

  type Row = { id: string; card: string; phrase: string | null; lookingFor: string[]; birthYear: number; district: string | null; hideAge: boolean; hideDistrict: boolean; only: boolean; event: string | null };
  app.get('/dating/cards', async (req) => {
    const { me, p } = await active(req);
    const left = Math.max(0, DAILY_CARDS - (await used(me)));
    if (p.paused || !left) return { items: [], left };
    const found = (await db.execute<Row & Record<string, unknown>>(sql`select * from (
      select u.id, d.asked_at, d.card_id as card, d.phrase, d.looking_for as "lookingFor", d.birth_year as "birthYear", d.district, d.hide_age as "hideAge", d.hide_district as "hideDistrict", d.only_same_event as only, ${common(me)} as event
      from dating_profiles d join users u on u.id = d.user_id
      where ${visible(me)} and d.looking_for && ${sql`array[${sql.join((p.lookingFor ?? []).map((g) => sql`${g}`), sql`, `)}]::text[]`}
        and not exists (select 1 from swipes s where s.from_id = ${me} and s.to_id = u.id)
      
      ) x order by x.event is null, x.asked_at desc limit ${LOOK_AT}`)).rows.filter((r) => r.event || (!r.only && !p.onlySameEvent));
    if (!found.length) return { items: [], left };
    const a = await rated(me);
    const scored = [];
    for (const r of found) {
      const b = await rated(r.id);
      const m = computeMatch({ a: a.films, b: b.films, ratersCount: () => 1, sharedEvents: r.event ? 1 : 0 });
      if (m) scored.push({ r, m, counts: b.counts, films: b.films });
    }
    scored.sort((x, y) => Number(!!y.r.event) - Number(!!x.r.event) || y.m.score - x.m.score);
    const items = await Promise.all(scored.slice(0, left).map(async ({ r, m, counts, films }) => {
      const his = new Map(films.map((f) => [f.workId, f.rating]));
      const both = a.films.filter((f) => f.rating >= 4.5 && (his.get(f.workId) ?? 0) >= 4.5).slice(0, 6).map((f) => f.workId);
      const see = datingVisible('card', { age: r.hideAge, district: r.hideDistrict });
      return {
        id: r.card, common: m.common, match: Math.round(m.score * 100), scale: counts, mine: a.counts, loved: await filmsOf(both, req),
        phrase: r.phrase, lookingFor: r.lookingFor, age: see.age ? new Date().getUTCFullYear() - r.birthYear - 1 : null, district: see.district ? r.district : null, event: await eventOf(r.event),
      };
    }));
    return { items, left };
  });
  const filmsOf = async (ids: string[], req: FastifyRequest) => ids.length
    ? db.select({ id: works.id, title: shownTitle(req.lang), year: works.year, poster: works.posterPath }).from(works).where(sql`${works.id} in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})`) : [];
  const eventOf = async (id: string | null) => (id ? (await db.execute<{ id: string; title: string; startsAt: string; place: string }>(sql`select id, title, place, starts_at as "startsAt" from events where id = ${id}`)).rows[0] ?? null : null);

  // Человек по номеру карточки
  async function person(req: FastifyRequest, me: string) {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const r = await db.execute<{ id: string; tgId: string; lang: string; name: string; off: boolean }>(sql`select u.id, u.tg_id as "tgId", u.lang, u.name, coalesce((u.notification_groups->>'people')::boolean, true) = false as off
      from dating_profiles d join users u on u.id = d.user_id where d.card_id = ${id} and ${visible(me)}`);
    if (!r.rows[0]) throw new ApiError(404, 'card', 'Этой анкеты больше нет');
    return r.rows[0];
  }
  const said = (from: string, to: string) => db.query.swipes.findFirst({ where: and(eq(swipes.fromId, from), eq(swipes.toId, to)) });

  app.put('/dating/cards/:id', async (req) => {
    const { me, u, p } = await active(req);
    const { interested } = z.object({ interested: z.boolean() }).parse(req.body);
    if (p.paused) throw new ApiError(409, 'paused', 'Анкета на паузе. Сначала верни её');
    const to = await person(req, me);
    if (!(await said(me, to.id)) && (await used(me)) >= DAILY_CARDS) throw new ApiError(429, 'daily-limit', 'На сегодня анкеты закончились, новые будут завтра');
    const before = await said(me, to.id);
    if (before?.interested) return { mutual: !!(await said(to.id, me))?.interested };
    await db.insert(swipes).values({ fromId: me, toId: to.id, interested }).onConflictDoUpdate({ target: [swipes.fromId, swipes.toId], set: { interested, at: new Date() } });
    if (!interested) return { mutual: false }; // другой об этом не узнает
    const mutual = !!(await said(to.id, me))?.interested;
    if (mutual && !to.off) await bot?.people(Number(to.tgId), langOf(to.lang), 'mutual', u.name.trim().split(/\s+/)[0]!, 'dating').catch((e) => req.log.warn(cleanMessage(e)));
    return { mutual };
  });
  // «Дальше» нажато случайно
  app.delete('/dating/cards/:id', async (req) => {
    const { me } = await active(req);
    const to = await person(req, me);
    await db.delete(swipes).where(and(eq(swipes.fromId, me), eq(swipes.toId, to.id), eq(swipes.interested, false)));
    return { ok: true };
  });

  // Взаимно: имя и общий показ. Фото и Telegram каждый открывает сам
  app.get('/dating/matches', async (req) => {
    const { me } = await mine(req);
    const r = await db.execute<{ id: string; card: string; name: string; handle: string | null; photo: string | null; telegram: string | null; gavePhoto: boolean; gaveTelegram: boolean; event: string | null; phrase: string | null }>(sql`
      select u.id, d.card_id as card, split_part(u.name, ' ', 1) as name, case when u.opened_at is not null then u.handle end as handle, case when his.photo then u.photo_url end as photo, his.telegram,
        coalesce(my.photo, false) as "gavePhoto", my.telegram is not null as "gaveTelegram", ${common(me)} as event, d.phrase
      from swipes s join swipes t on t.from_id = s.to_id and t.to_id = s.from_id and t.interested join dating_profiles d on d.user_id = s.to_id join users u on u.id = d.user_id
      left join photo_shares his on his.owner_id = u.id and his.viewer_id = ${me} left join photo_shares my on my.owner_id = ${me} and my.viewer_id = u.id
      where s.from_id = ${me} and s.interested and ${visible(me)} order by greatest(s.at, t.at) desc limit 100`);
    return { items: await Promise.all(r.rows.map(async ({ id: _, card, event, ...x }) => ({ id: card, ...x, event: await eventOf(event) }))) };
  });

  app.put('/dating/matches/:id/share', async (req) => {
    const { me, u } = await active(req);
    const b = z.object({ photo: z.boolean().optional(), telegram: z.boolean().optional() }).parse(req.body);
    const to = await person(req, me);
    if (!(await said(me, to.id))?.interested || !(await said(to.id, me))?.interested) throw new ApiError(403, 'not-mutual', 'Открыться можно после взаимного «Интересно»');
    if (b.photo && !u.photoUrl) throw new ApiError(409, 'no-photo', 'В Telegram у тебя нет фото, или оно скрыто');
    const telegram = b.telegram ? await bot?.telegram(u.tgId).catch((e) => (req.log.warn(cleanMessage(e)), null)) ?? null : b.telegram === false ? null : undefined;
    if (b.telegram && !telegram) throw new ApiError(409, 'no-username', 'Сначала заведи имя пользователя в настройках Telegram');
    const set = { ...(b.photo === undefined ? {} : { photo: b.photo }), ...(telegram === undefined ? {} : { telegram }) };
    if (Object.keys(set).length) await db.insert(photoShares).values({ ownerId: me, viewerId: to.id, ...set }).onConflictDoUpdate({ target: [photoShares.ownerId, photoShares.viewerId], set });
    return { ok: true };
  });
  // Разойтись: открытое закрывается у обоих
  const part = (me: string, other: string) => db.transaction(async (tx) => {
    await tx.update(swipes).set({ interested: false }).where(and(eq(swipes.fromId, me), eq(swipes.toId, other)));
    await tx.delete(photoShares).where(or(and(eq(photoShares.ownerId, me), eq(photoShares.viewerId, other)), and(eq(photoShares.ownerId, other), eq(photoShares.viewerId, me))));
  });
  app.delete('/dating/matches/:id', async (req) => {
    const { me } = await mine(req);
    await part(me, (await person(req, me)).id);
    return { ok: true };
  });

  // Жалоба и блокировка одним нажатием. Анкету видят незнакомые люди, поэтому прячем её сразу, до решения автора
  app.post('/dating/cards/:id/report', async (req) => {
    const { me } = await active(req);
    const { reason } = z.object({ reason: z.enum(['rude', 'spam', 'other']).nullable() }).parse(req.body);
    const to = await person(req, me);
    if (reason && (await db.$count(reports, and(eq(reports.reporterId, me), gt(reports.createdAt, dayAgo())))) >= 20) throw new ApiError(429, 'too-many', 'На сегодня жалоб хватит, продолжи завтра');
    await db.insert(blocks).values({ blockerId: me, blockedId: to.id }).onConflictDoNothing();
    await part(me, to.id);
    if (reason) {
      const d = await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, to.id) });
      const h = await db.query.users.findFirst({ where: eq(users.id, to.id) });
      const [r] = await db.insert(reports).values({ reporterId: me, targetType: 'dating', targetId: to.id, reason }).returning();
      const times = await db.$count(reports, and(eq(reports.targetType, 'dating'), eq(reports.targetId, to.id), eq(reports.status, 'open')));
      if (times >= 2) await db.update(datingProfiles).set({ approved: false, reviewedAt: null }).where(eq(datingProfiles.userId, to.id));
      await bot?.report(r!.id, { type: 'dating', reason, handle: h?.handle ?? null, text: `${to.name}. ${d?.phrase ?? ''}`, times, hidden: times >= 2 }).catch((e) => req.log.warn(cleanMessage(e)));
    }
    return { ok: true };
  });
}
