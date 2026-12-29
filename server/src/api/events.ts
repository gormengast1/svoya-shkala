import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import type { PeopleNews } from '../bot/bots.ts';
import { clubs, eventRsvps, events, organizerRequests, users, works } from '../db/schema.ts';
import { eventAttendeesView } from '../domain/privacy.ts';
import { eventsWhere, requireOrganizer } from '../services/events.ts';
import { cleanMessage } from '../services/faults.ts';
import { photo, seenBy, type Person } from '../services/people.ts';
import { langOf } from '../services/titles.ts';

const link = z.string().trim().max(300).refine((s) => {
  try {
    return new URL(s).protocol === 'https:';
  } catch {
    return false;
  }
}, 'Ссылка начинается с https://');
const optional = (max: number) => z.string().trim().max(max).nullish().transform((s) => s || null);
const YEAR = 366 * 86_400_000;

// Показы только вживую и только от проверенных организаторов. Деньги идут мимо нас: цена и ссылка
export async function eventRoutes(app: FastifyInstance, { db, jobs, bot, config }: Deps) {
  const idOf = (req: FastifyRequest) => z.object({ id: z.string().uuid() }).parse(req.params).id;
  const missing = () => new ApiError(404, 'event', 'Этого показа нет');
  const one = async (viewer: string, req: FastifyRequest, id: string) => {
    const [ev] = await eventsWhere(db, viewer, req.lang, sql`v.id = ${id}`, sql`v.id`, 1);
    if (!ev) throw missing();
    return ev;
  };

  app.get('/events', async (req) => {
    const viewer = requireUser(req);
    // начался пару часов назад — ещё показываем: туда можно успеть
    const [soon, mine] = await Promise.all([
      eventsWhere(db, viewer, req.lang, sql`v.status = 'published' and v.starts_at > now() - interval '2 hours'`, sql`v.starts_at`, 60),
      eventsWhere(db, viewer, req.lang, sql`v.status = 'published' and v.starts_at <= now() - interval '2 hours' and v.starts_at > now() - interval '14 days' and exists (select 1 from event_rsvps r where r.event_id = v.id and r.user_id = ${viewer} and r.status = 'going')`, sql`v.starts_at desc`, 5),
    ]);
    return { items: soon, ask: mine }; // ask: был или нет, ещё не сказал
  });

  // Кто идёт: до своего «Иду» только число, потом открытые профили тех, кто идёт туда же
  app.get('/events/:id', async (req) => {
    const viewer = requireUser(req);
    const ev = await one(viewer, req, idOf(req));
    const see = eventAttendeesView(ev.my === 'going' || ev.my === 'attended') === 'profiles';
    const people = see ? (await db.execute<Person & Record<string, unknown>>(sql`
      select u.handle, u.name, ${photo} as photo from event_rsvps r join users u on u.id = r.user_id
      where r.event_id = ${ev.id} and r.status in ('going', 'attended') and u.id <> ${viewer} and u.handle is not null and ${seenBy(viewer)} order by r.updated_at limit 60`)).rows : [];
    return { ...ev, people };
  });

  app.put('/events/:id/rsvp', async (req) => {
    const viewer = requireUser(req);
    const { status } = z.object({ status: z.enum(['want', 'going', 'attended', 'missed']).nullable() }).parse(req.body);
    const ev = await one(viewer, req, idOf(req));
    const started = new Date(ev.startsAt).getTime() < Date.now();
    if (ev.status !== 'published' && status) throw new ApiError(409, 'cancelled', 'Показ отменили');
    if ((status === 'attended' || status === 'missed') && !started) throw new ApiError(409, 'not-yet', 'Показ ещё не начался');
    if (status == null) await db.delete(eventRsvps).where(and(eq(eventRsvps.eventId, ev.id), eq(eventRsvps.userId, viewer)));
    else await db.insert(eventRsvps).values({ eventId: ev.id, userId: viewer, status }).onConflictDoUpdate({ target: [eventRsvps.eventId, eventRsvps.userId], set: { status, updatedAt: new Date() } });
    if (status === 'going' && !started) await jobs.send('events.schedule-reminders', { eventId: ev.id, userId: viewer });
    return one(viewer, req, ev.id);
  });

  // ── Организатору ──
  const body = z.object({
    title: z.string().trim().min(1).max(120),
    workId: z.string().uuid().nullish(),
    clubId: z.string().uuid().nullish(),
    place: z.string().trim().min(1).max(160),
    startsAt: z.iso.datetime({ offset: true }).transform((s) => new Date(s)),
    price: optional(60),
    url: link.nullish(),
    note: optional(600),
  });
  async function valid(req: FastifyRequest, org: { id: string }) {
    const { url, ...b } = body.parse(req.body);
    if (b.startsAt.getTime() < Date.now() || b.startsAt.getTime() > Date.now() + YEAR) throw new ApiError(400, 'date', 'Дата показа должна быть в будущем, не дальше года');
    if (b.workId && !(await db.query.works.findFirst({ where: and(eq(works.id, b.workId), eq(works.kind, 'film')) }))) throw new ApiError(404, 'work', 'Не нашли этот фильм');
    if (b.clubId && !(await db.$count(clubs, and(eq(clubs.id, b.clubId), eq(clubs.ownerId, org.id), sql`${clubs.deletedAt} is null`)))) throw new ApiError(404, 'club', 'Этого клуба нет');
    return { ...b, workId: b.workId ?? null, clubId: b.clubId ?? null, ticketUrl: url ?? null };
  }
  async function own(req: FastifyRequest) {
    const org = await requireOrganizer(db, req, config.ADMIN_TG_ID);
    const ev = await db.query.events.findFirst({ where: eq(events.id, idOf(req)) });
    if (!ev || (ev.organizerId !== org.id && !org.admin)) throw missing();
    return { org, ev };
  }
  // отменили или перенесли: пишем каждому, кто собирался, иначе человек придёт зря
  async function tellAll(req: FastifyRequest, ev: typeof events.$inferSelect, kind: PeopleNews) {
    const going = await db.select({ tgId: users.tgId, lang: users.lang }).from(eventRsvps).innerJoin(users, eq(users.id, eventRsvps.userId))
      .where(and(eq(eventRsvps.eventId, ev.id), inArray(eventRsvps.status, ['going', 'want']), sql`${users.deletedAt} is null and ${users.id} <> ${ev.organizerId}`)).limit(500);
    for (let i = 0; i < going.length; i += 20) await Promise.all(going.slice(i, i + 20).map((u) => bot?.people(u.tgId, langOf(u.lang), kind, ev.title, `event_${ev.id}`).catch((e) => req.log.warn(cleanMessage(e)))));
  }

  app.post('/events', async (req) => {
    const org = await requireOrganizer(db, req, config.ADMIN_TG_ID);
    if ((await db.$count(events, and(eq(events.organizerId, org.id), sql`${events.createdAt} > now() - interval '1 day'`))) >= 20) throw new ApiError(429, 'too-many', 'На сегодня показов хватит, продолжи завтра');
    const [ev] = await db.insert(events).values({ ...(await valid(req, org)), organizerId: org.id }).returning();
    return one(org.id, req, ev!.id);
  });

  app.put('/events/:id', async (req) => {
    const { org, ev } = await own(req);
    if (ev.status !== 'published') throw new ApiError(409, 'cancelled', 'Показ отменили');
    const next = await valid(req, { id: ev.organizerId });
    await db.update(events).set(next).where(eq(events.id, ev.id));
    if (next.startsAt.getTime() !== ev.startsAt.getTime() || next.place !== ev.place) {
      await tellAll(req, { ...ev, ...next }, 'eventMoved');
      const going = await db.query.eventRsvps.findMany({ where: and(eq(eventRsvps.eventId, ev.id), eq(eventRsvps.status, 'going')) });
      for (const r of going) await jobs.send('events.schedule-reminders', { eventId: ev.id, userId: r.userId });
    }
    return one(org.id, req, ev.id);
  });

  app.delete('/events/:id', async (req) => {
    const { ev } = await own(req);
    if (ev.status === 'published') {
      await db.update(events).set({ status: 'cancelled' }).where(eq(events.id, ev.id));
      if (ev.startsAt.getTime() > Date.now()) await tellAll(req, ev, 'eventCancelled');
    }
    return { ok: true };
  });

  app.get('/me/organizer', async (req) => {
    const id = requireUser(req);
    const u = (await db.query.users.findFirst({ where: eq(users.id, id) }))!;
    const r = await db.query.organizerRequests.findFirst({ where: eq(organizerRequests.userId, id) });
    return { can: u.role !== 'user' || u.tgId === config.ADMIN_TG_ID, asked: r?.status ?? null };
  });

  app.post('/me/organizer', async (req) => {
    const id = requireUser(req);
    const { about } = z.object({ about: z.string().trim().min(10).max(600) }).parse(req.body);
    if (!config.ADMIN_TG_ID) throw new ApiError(503, 'off', 'Заявки пока не принимаем');
    const u = (await db.query.users.findFirst({ where: eq(users.id, id) }))!;
    const [r] = await db.insert(organizerRequests).values({ userId: id, about, at: new Date() }).onConflictDoUpdate({
      target: organizerRequests.userId, set: { about, status: 'pending', at: new Date() }, setWhere: sql`${organizerRequests.status} = 'rejected' and ${organizerRequests.at} < now() - interval '7 days'`,
    }).returning();
    if (!r) throw new ApiError(409, 'asked', 'Заявка уже отправлена. Ответ придёт в бот');
    await bot?.ask('org', id, r.at, `Хочет проводить показы: ${u.name}${u.handle ? `, @${u.handle} в Кинокубрике` : ''}\n\n${about}`).catch((e) => req.log.warn(cleanMessage(e)));
    return { can: false, asked: 'pending' };
  });
}
