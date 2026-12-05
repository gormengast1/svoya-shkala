import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, gte, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { datingProfiles, eventRsvps, events, users } from '../db/schema.ts';
import { eventAttendeesView } from '../domain/privacy.ts';
import { publicEvent } from './eventManage.ts';

export async function eventRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  app.get('/events', async (req) => {
    requireUser(req);
    const { kind } = z.object({ kind: z.enum(['screening', 'book', 'talk']).optional() }).parse(req.query);
    const where = [eq(events.status, 'published'), eq(events.visibility, 'public'), gte(events.startsAt, new Date())];
    if (kind) where.push(eq(events.kind, kind));
    const list = await db.select().from(events).where(and(...where)).orderBy(asc(events.startsAt)).limit(50);
    return list.map(publicEvent);
  });

  // Кто идёт: до своего «иду» — только число людей с похожим вкусом,
  // анкеты — только тем, кто сам идёт на этот показ.
  app.get('/events/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const ev = await db.query.events.findFirst({ where: eq(events.id, id) });
    if (!ev) throw new ApiError(404, 'event', 'Показ не найден');
    const mine = await db.query.eventRsvps.findFirst({ where: and(eq(eventRsvps.eventId, id), eq(eventRsvps.userId, userId)) });
    const host = ev.organizerId === userId;
    // домашний показ и непроверенные события видят только хозяин и его гости
    if ((ev.visibility === 'invite' || ev.status !== 'published') && !host && !mine) throw new ApiError(404, 'event', 'Показ не найден');
    const [counts] = await db
      .select({
        going: sql<number>`count(*) filter (where ${eventRsvps.status} = 'going')::int`,
        want: sql<number>`count(*) filter (where ${eventRsvps.status} = 'want')::int`,
      })
      .from(eventRsvps)
      .where(eq(eventRsvps.eventId, id));

    const view = eventAttendeesView(mine?.status === 'going');
    let people: { id: string; name: string }[] = [];
    if (view === 'profiles') {
      people = await db
        .select({ id: users.id, name: users.name })
        .from(eventRsvps)
        .innerJoin(users, eq(users.id, eventRsvps.userId))
        .innerJoin(datingProfiles, eq(datingProfiles.userId, users.id))
        .where(and(eq(eventRsvps.eventId, id), eq(eventRsvps.status, 'going'), eq(datingProfiles.enabled, true), eq(datingProfiles.approved, true)))
        .limit(50);
      people = people.filter((p) => p.id !== userId);
    }
    return { event: host ? { ...publicEvent(ev), inviteToken: ev.inviteToken } : publicEvent(ev), my: mine?.status ?? null, confirmed: mine?.confirmed ?? null, counts, attendees: { view, people } };
  });

  app.put('/events/:id/rsvp', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { status } = z.object({ status: z.enum(['want', 'going', 'attended', 'missed']).nullable() }).parse(req.body);
    if (status == null) {
      await db.delete(eventRsvps).where(and(eq(eventRsvps.eventId, id), eq(eventRsvps.userId, userId)));
      return { ok: true };
    }
    await db
      .insert(eventRsvps)
      .values({ eventId: id, userId, status })
      .onConflictDoUpdate({ target: [eventRsvps.eventId, eventRsvps.userId], set: { status, updatedAt: new Date() } });
    if (status === 'going') await jobs.send('events.schedule-reminders', { eventId: id, userId });
    return { ok: true };
  });
}
