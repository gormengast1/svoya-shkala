// Добавление и жизнь событий (docs/events.md): пост → черновики → публикация, серии, домашний показ,
// перенос и отмена, «был» по QR, «после показа», «лишний билет», «хочу на большом экране».

import type { FastifyInstance } from 'fastify';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { bigScreenWants, eventDrafts, eventRsvps, events, users } from '../db/schema.ts';
import { dedupKey } from '../domain/eventText.ts';
import {
  afterShowOpen, canTransition, checkinOpen, hallScale, hallSplit, homeAddressVisible, publishTarget, seriesDates,
  type EventStatus, type Role,
} from '../domain/eventLifecycle.ts';
import { importPost, startsAtOf } from '../services/eventImport.ts';

const Session = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/), title: z.string().min(1).max(200), hall: z.string().max(20).nullish() });

/** Поля события, которые нельзя отдавать всем подряд. */
export function publicEvent<T extends Record<string, unknown>>(ev: T) {
  const { inviteToken: _i, homeAddress: _h, checkinSecret: _c, sources: _s, dedupKey: _d, ...rest } = ev as Record<string, unknown>;
  return rest as Omit<T, 'inviteToken' | 'homeAddress' | 'checkinSecret' | 'sources' | 'dedupKey'>;
}

export async function eventManageRoutes(app: FastifyInstance, { db, ai, jobs, config }: Deps) {
  const roleOf = async (userId: string): Promise<Role> => (await db.query.users.findFirst({ where: eq(users.id, userId) }))?.role ?? 'user';
  const mustOwn = async (userId: string, id: string) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, id) });
    if (!ev) throw new ApiError(404, 'event', 'Событие не найдено');
    return { ev, owner: ev.organizerId === userId, role: await roleOf(userId) };
  };

  // 1. Вставить анонс (то же, что пересылка поста боту)
  app.post('/events/import', async (req) => {
    const userId = requireUser(req);
    const { text } = z.object({ text: z.string().min(10).max(8000) }).parse(req.body);
    return importPost(db, ai, userId, text);
  });

  app.get('/events/drafts/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const d = await db.query.eventDrafts.findFirst({ where: and(eq(eventDrafts.id, id), eq(eventDrafts.userId, userId)) });
    if (!d) throw new ApiError(404, 'draft', 'Черновик не найден');
    return { draftId: d.id, ...(d.parsed as object) };
  });

  // 2. Опубликовать сеансы (из черновика, формы или серии)
  app.post('/events/bulk', async (req) => {
    const userId = requireUser(req);
    const b = z
      .object({
        draftId: z.string().uuid().optional(),
        place: z.string().min(2).max(200),
        kind: z.enum(['screening', 'book', 'talk']).default('screening'),
        price: z.string().max(80).nullish(),
        ticketUrl: z.string().url().nullish(),
        seats: z.number().int().positive().max(5000).nullish(),
        langs: z.array(z.enum(['ru', 'uz', 'en', 'original', 'subtitles'])).default([]),
        visibility: z.enum(['public', 'invite']).default('public'),
        homeAddress: z.string().max(300).nullish(),
        durationMin: z.number().int().min(20).max(600).nullish(),
        sessions: z.array(Session).min(1).max(60),
        repeatWeekly: z.number().int().min(2).max(52).optional(), // серия: каждую неделю, N раз
      })
      .parse(req.body);
    if (b.visibility === 'invite' && !b.homeAddress) throw new ApiError(400, 'address', 'Для домашнего показа нужен адрес — гости увидят его за 3 часа');
    const role = await roleOf(userId);
    const status: EventStatus = publishTarget(role, b.visibility);
    const seriesId = b.repeatWeekly ? crypto.randomUUID() : null;
    const all = b.repeatWeekly
      ? b.sessions.flatMap((s) => seriesDates(s.date, s.time, b.repeatWeekly!).map((dt) => ({ ...s, date: dt.slice(0, 10), time: dt.slice(11) })))
      : b.sessions;

    const created: string[] = [];
    const merged: string[] = [];
    for (const s of all) {
      const startsAt = startsAtOf(s);
      const key = b.visibility === 'public' ? dedupKey(b.place, startsAt, s.title) : null;
      if (key) {
        const dup = await db.execute<{ id: string }>(sql`select id from events where dedup_key = ${key} and status <> 'cancelled' limit 1`);
        if (dup.rows[0]) {
          // повтор: к оригиналу добавляем источник, второе событие не создаём
          await db.execute(sql`update events set sources = sources || ${JSON.stringify([{ by: userId, at: new Date().toISOString() }])}::jsonb where id = ${dup.rows[0].id}`);
          merged.push(dup.rows[0].id);
          continue;
        }
      }
      const work = await db.execute<{ id: string }>(sql`
        select w.id from works w left join work_texts t on t.work_id = w.id
        where lower(coalesce(t.title, w.original_title)) = lower(${s.title}) or lower(w.original_title) = lower(${s.title})
        order by w.year desc nulls last limit 1`);
      const [ev] = await db
        .insert(events)
        .values({
          organizerId: userId, workId: work.rows[0]?.id ?? null, kind: b.kind, title: s.title, place: b.place, startsAt,
          price: b.price ?? null, ticketUrl: b.ticketUrl ?? null, seats: b.seats ?? null, status, visibility: b.visibility,
          homeAddress: b.homeAddress ?? null, hall: s.hall ?? null, langs: b.langs, durationMin: b.durationMin ?? null, seriesId,
          dedupKey: key, sources: [{ by: userId, at: new Date().toISOString(), draft: b.draftId ?? null }],
          inviteToken: b.visibility === 'invite' ? randomBytes(9).toString('base64url') : null,
        })
        .returning({ id: events.id });
      created.push(ev!.id);
      if (ev?.id && b.visibility === 'public' && status === 'published') await jobs.send('events.big-screen', { eventId: ev.id });
    }
    if (status === 'review' && created.length) await jobs.send('events.review', { eventIds: created, by: userId });
    if (b.draftId) await db.delete(eventDrafts).where(and(eq(eventDrafts.id, b.draftId), eq(eventDrafts.userId, userId)));
    return { status, created, merged };
  });

  // 3. Перенос и отмена: все «Иду» сохраняются, людям приходит сообщение
  app.post('/events/:id/status', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { to, date, time } = z.object({ to: z.enum(['published', 'cancelled', 'review', 'draft']), date: z.string().optional(), time: z.string().optional() }).parse(req.body);
    const { ev, owner, role } = await mustOwn(userId, id);
    if (!canTransition(ev.status as EventStatus, to, { role, owner })) throw new ApiError(403, 'transition', 'Так поменять событие нельзя');
    if (ev.status === 'published' && to === 'published') {
      if (!date || !time) throw new ApiError(400, 'move', 'Укажите новую дату и время');
      const startsAt = startsAtOf({ date, time });
      await db.update(events).set({ startsAt, movedFrom: ev.startsAt, dedupKey: ev.visibility === 'public' ? dedupKey(ev.place, startsAt, ev.title) : null }).where(eq(events.id, id));
      await jobs.send('events.moved', { eventId: id, kind: 'moved' });
      return { ok: true };
    }
    await db.update(events).set({ status: to }).where(eq(events.id, id));
    if (to === 'cancelled') await jobs.send('events.moved', { eventId: id, kind: 'cancelled' });
    return { ok: true };
  });

  // 4. Домашний показ: ссылка-приглашение, хозяин подтверждает, адрес — за 3 часа
  app.get('/events/:id/invite', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { ev, owner } = await mustOwn(userId, id);
    if (!owner || ev.visibility !== 'invite') throw new ApiError(403, 'invite', 'Приглашение — только у хозяина домашнего показа');
    return { link: `${config.MINI_APP_URL}?startapp=join_${ev.inviteToken}` };
  });

  app.post('/events/join/:token', async (req) => {
    const userId = requireUser(req);
    const { token } = z.object({ token: z.string().min(8).max(40) }).parse(req.params);
    const ev = await db.query.events.findFirst({ where: eq(events.inviteToken, token) });
    if (!ev || ev.status !== 'published') throw new ApiError(404, 'invite', 'Приглашение не действует');
    await db.insert(eventRsvps).values({ eventId: ev.id, userId, status: 'going', confirmed: false }).onConflictDoNothing();
    return { eventId: ev.id, waiting: true };
  });

  app.post('/events/:id/guests/:guestId', async (req) => {
    const userId = requireUser(req);
    const { id, guestId } = z.object({ id: z.string().uuid(), guestId: z.string().uuid() }).parse(req.params);
    const { confirmed } = z.object({ confirmed: z.boolean() }).parse(req.body);
    const { owner } = await mustOwn(userId, id);
    if (!owner) throw new ApiError(403, 'guests', 'Гостей подтверждает хозяин');
    if (confirmed) await db.update(eventRsvps).set({ confirmed: true }).where(and(eq(eventRsvps.eventId, id), eq(eventRsvps.userId, guestId)));
    else await db.delete(eventRsvps).where(and(eq(eventRsvps.eventId, id), eq(eventRsvps.userId, guestId)));
    return { ok: true };
  });

  app.get('/events/:id/address', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const ev = await db.query.events.findFirst({ where: eq(events.id, id) });
    if (!ev || ev.visibility !== 'invite') throw new ApiError(404, 'event', 'Событие не найдено');
    const me = await db.query.eventRsvps.findFirst({ where: and(eq(eventRsvps.eventId, id), eq(eventRsvps.userId, userId)) });
    const ok = homeAddressVisible(new Date(), ev.startsAt, { host: ev.organizerId === userId, confirmed: Boolean(me?.confirmed && me.status === 'going') });
    return ok ? { address: ev.homeAddress } : { address: null, opensAt: new Date(ev.startsAt.getTime() - 3 * 3600_000).toISOString() };
  });

  // 5. «Был» по QR: у организатора код меняется каждые 10 минут
  const qr = (eventId: string, secret: string, slot: number) => createHmac('sha256', `${config.SESSION_SECRET}:${secret}`).update(`${eventId}:${slot}`).digest('base64url').slice(0, 16);
  app.get('/events/:id/checkin', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { ev, owner, role } = await mustOwn(userId, id);
    if (!owner && role !== 'admin') throw new ApiError(403, 'checkin', 'QR — у организатора');
    let secret = ev.checkinSecret;
    if (!secret) {
      secret = randomBytes(12).toString('base64url');
      await db.update(events).set({ checkinSecret: secret }).where(eq(events.id, id));
    }
    const slot = Math.floor(Date.now() / 600_000);
    return { link: `${config.MINI_APP_URL}?startapp=was_${id}_${qr(id, secret, slot)}`, validFor: 600 };
  });

  app.post('/events/checkin', async (req) => {
    const userId = requireUser(req);
    const { eventId, code } = z.object({ eventId: z.string().uuid(), code: z.string().length(16) }).parse(req.body);
    const ev = await db.query.events.findFirst({ where: eq(events.id, eventId) });
    if (!ev?.checkinSecret) throw new ApiError(404, 'checkin', 'Код не действует');
    const slot = Math.floor(Date.now() / 600_000);
    const good = [slot, slot - 1].some((s) => timingSafeEqual(Buffer.from(qr(eventId, ev.checkinSecret!, s)), Buffer.from(code)));
    if (!good) throw new ApiError(400, 'checkin', 'Код устарел — попросите показать QR ещё раз');
    if (!checkinOpen(new Date(), ev.startsAt, ev.durationMin ?? 150)) throw new ApiError(400, 'checkin', 'Отметиться можно с 30 минут до начала до часа после конца');
    await db
      .insert(eventRsvps)
      .values({ eventId, userId, status: 'attended', checkedInAt: new Date() })
      .onConflictDoUpdate({ target: [eventRsvps.eventId, eventRsvps.userId], set: { status: 'attended', checkedInAt: new Date(), updatedAt: new Date() } });
    // в дневник — одним касанием: клиент открывает запись с этой датой и местом
    return { ok: true, log: ev.workId ? { workId: ev.workId, watchedOn: ev.startsAt.toISOString().slice(0, 10), place: ev.place } : null };
  });

  // 6. После показа: шкала зала и «зал разделился» (только по отметившимся)
  app.get('/events/:id/after', async (req) => {
    requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const ev = await db.query.events.findFirst({ where: eq(events.id, id) });
    if (!ev) throw new ApiError(404, 'event', 'Событие не найдено');
    const open = afterShowOpen(new Date(), ev.startsAt, ev.durationMin ?? 150);
    if (!ev.workId) return { open, hall: null, split: false };
    const r = await db.execute<{ rating2: number }>(sql`
      select distinct on (e.user_id) e.rating2 from event_rsvps r join entries e on e.user_id = r.user_id and e.work_id = ${ev.workId}
      where r.event_id = ${id} and r.checked_in_at is not null and e.rating2 is not null and not e.hidden
      order by e.user_id, e.created_at desc`);
    const g = await db.execute<{ mean: number | null }>(sql`select avg(rating2)::float / 2 as mean from entries where work_id = ${ev.workId} and rating2 is not null and not hidden`);
    const ratings = r.rows.map((x) => x.rating2 / 2);
    return { open, hall: hallScale(ratings, g.rows[0]?.mean ?? null), split: hallSplit(ratings) };
  });

  // 7. «Лишний билет» — сообщение людям с этим фильмом в «Хочу» и похожим вкусом
  app.post('/events/:id/spare-ticket', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { count } = z.object({ count: z.number().int().min(1).max(4) }).parse(req.body);
    const me = await db.query.eventRsvps.findFirst({ where: and(eq(eventRsvps.eventId, id), eq(eventRsvps.userId, userId)) });
    if (me?.status !== 'going') throw new ApiError(403, 'spare', 'Лишний билет можно отдать, когда сам идёшь');
    await jobs.send('events.spare-ticket', { eventId: id, from: userId, count }, { singletonKey: `spare:${id}:${userId}` });
    return { ok: true };
  });

  // 8. «Хочу на большом экране» и спрос для организаторов
  app.put('/works/:id/big-screen', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { on } = z.object({ on: z.boolean() }).parse(req.body);
    if (on) await db.insert(bigScreenWants).values({ userId, workId: id }).onConflictDoNothing();
    else await db.delete(bigScreenWants).where(and(eq(bigScreenWants.userId, userId), eq(bigScreenWants.workId, id)));
    const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(bigScreenWants).where(eq(bigScreenWants.workId, id));
    return { wants: c?.n ?? 0 };
  });

  app.get('/organizer/demand', async (req) => {
    const userId = requireUser(req);
    if ((await roleOf(userId)) === 'user') throw new ApiError(403, 'demand', 'Спрос видят организаторы');
    const r = await db.execute<{ work_id: string; title: string; year: number | null; wants: number; last30: number }>(sql`
      select w.id as work_id, coalesce((select t.title from work_texts t where t.work_id = w.id and t.lang = 'ru'), w.original_title) as title, w.year,
        count(*)::int as wants, count(*) filter (where b.at > now() - interval '30 days')::int as last30
      from big_screen_wants b join works w on w.id = b.work_id
      group by w.id order by wants desc limit 30`);
    return r.rows;
  });
}
