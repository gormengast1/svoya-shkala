import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { clubMembers, clubs, polls, pollVotes, users, works } from '../db/schema.ts';
import { eventsWhere, requireOrganizer } from '../services/events.ts';
import { cleanMessage } from '../services/faults.ts';
import { photo, seenBy, shared, type Person } from '../services/people.ts';
import { langOf, shownTitle } from '../services/titles.ts';

const CLUBS = 5;
const MEAN_FROM = 5; // среднюю клуба показываем от пяти оценивших: иначе видно, кто что поставил
const fields = z.object({
  name: z.string().trim().min(2).max(60),
  about: z.string().trim().max(600).nullish().transform((s) => s || null),
  chatUrl: z.string().trim().max(200).regex(/^https:\/\/t\.me\/[\w+/-]+$/, 'Ссылка на группу начинается с https://t.me/').nullish().transform((s) => s || null),
});

export async function clubRoutes(app: FastifyInstance, { db, bot, config }: Deps) {
  const idOf = (req: FastifyRequest) => z.object({ id: z.string().uuid() }).parse(req.params).id;
  // c — клуб, u — его хозяин
  const open = (viewer: string) => sql`(c.deleted_at is null and u.deleted_at is null and u.muted_at is null
    and not exists (select 1 from blocks b where (b.blocker_id = ${viewer} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${viewer})))`;
  type Lite = { id: string; name: string; about: string | null; chatUrl: string | null; members: number; joined: boolean; mine: boolean; next: string | null; poster: string | null };
  const clubsWhere = async (viewer: string, where = sql`true`) => (await db.execute<Lite & Record<string, unknown>>(sql`
    select c.id, c.name, c.about, c.chat_url as "chatUrl", c.owner_id = ${viewer} as mine, exists (select 1 from club_members m where m.club_id = c.id and m.user_id = ${viewer}) as joined,
      (select count(*)::int from club_members m join users x on x.id = m.user_id where m.club_id = c.id and x.deleted_at is null) as members, n.at as next, n.poster
    from clubs c join users u on u.id = c.owner_id left join lateral (select v.starts_at as at, w.poster_path as poster from events v left join works w on w.id = v.work_id
      where v.club_id = c.id and v.status = 'published' and v.starts_at > now() order by v.starts_at limit 1) n on true
    where ${open(viewer)} and ${where} order by joined desc, n.at nulls last, members desc, c.created_at limit 100`)).rows;
  async function club(req: FastifyRequest, id = idOf(req)) {
    const viewer = requireUser(req);
    const [c] = await clubsWhere(viewer, sql`c.id = ${id}`);
    if (!c) throw new ApiError(404, 'club', 'Этого клуба нет');
    return { viewer, c };
  }
  async function own(req: FastifyRequest, id = idOf(req)) {
    const org = await requireOrganizer(db, req, config.ADMIN_TG_ID);
    const c = await db.query.clubs.findFirst({ where: eq(clubs.id, id) });
    if (!c || (c.ownerId !== org.id && !org.admin)) throw new ApiError(404, 'club', 'Этого клуба нет');
    return { org, c };
  }

  app.get('/clubs', async (req) => ({ items: await clubsWhere(requireUser(req)) }));

  app.post('/clubs', async (req) => {
    const org = await requireOrganizer(db, req, config.ADMIN_TG_ID);
    const b = fields.parse(req.body);
    if ((await db.$count(clubs, and(eq(clubs.ownerId, org.id), sql`${clubs.deletedAt} is null`))) >= CLUBS) throw new ApiError(400, 'clubs-full', 'Больше пяти клубов пока нельзя');
    const [c] = await db.insert(clubs).values({ ...b, ownerId: org.id }).returning();
    await db.insert(clubMembers).values({ clubId: c!.id, userId: org.id });
    return { id: c!.id };
  });
  app.put('/clubs/:id', async (req) => {
    const { c } = await own(req);
    await db.update(clubs).set(fields.parse(req.body)).where(eq(clubs.id, c.id));
    return { ok: true };
  });
  // Удалённый клуб можно вернуть тем же нажатием «Вернуть»: участники и встречи на месте
  app.delete('/clubs/:id', async (req) => {
    const { c } = await own(req);
    await db.update(clubs).set({ deletedAt: new Date() }).where(eq(clubs.id, c.id));
    return { ok: true };
  });
  app.post('/clubs/:id/restore', async (req) => {
    const { c } = await own(req);
    await db.update(clubs).set({ deletedAt: null }).where(eq(clubs.id, c.id));
    return { ok: true };
  });

  app.get('/clubs/:id', async (req) => {
    const { viewer, c } = await club(req);
    const inClub = sql`v.club_id = ${c.id} and v.status = 'published'`;
    const [people, next, past, pollRow] = await Promise.all([
      db.execute<Person & Record<string, unknown>>(sql`select u.handle, u.name, ${photo} as photo from club_members m join users u on u.id = m.user_id
        where m.club_id = ${c.id} and u.handle is not null and ${seenBy(viewer)} order by m.at limit 60`),
      eventsWhere(db, viewer, req.lang, sql`${inClub} and v.starts_at > now() - interval '2 hours'`, sql`v.starts_at`, 20),
      eventsWhere(db, viewer, req.lang, sql`${inClub} and v.starts_at <= now() - interval '2 hours'`, sql`v.starts_at desc`, 60),
      db.query.polls.findFirst({ where: eq(polls.clubId, c.id), orderBy: desc(polls.createdAt) }),
    ]);
    // Как клуб оценил то, что смотрел вместе: только видимые другим оценки, последняя у каждого
    const films = [...new Set(past.flatMap((e) => e.workId ?? []))];
    const marks = films.length ? (await db.execute<{ id: string; mean: number; n: number }>(sql`
      select x.work_id as id, avg(x.rating2)::float / 2 as mean, count(*)::int as n from (
        select distinct on (e.user_id, e.work_id) e.user_id, e.work_id, e.rating2 from entries e join works w on w.id = e.work_id join club_members m on m.user_id = e.user_id and m.club_id = ${c.id} join users u on u.id = e.user_id
        where e.work_id in (${sql.join(films.map((f) => sql`${f}::uuid`), sql`, `)}) and e.rating2 is not null and ${shared} and u.opened_at is not null and u.deleted_at is null order by e.user_id, e.work_id, e.watched_on desc nulls last, e.created_at desc) x
      group by x.work_id having count(*) >= ${MEAN_FROM}`)).rows : [];
    const mean = new Map(marks.map((m) => [m.id, Math.round(m.mean * 10) / 10]));
    return { ...c, people: people.rows, events: next, past: past.map((e) => ({ ...e, mean: mean.get(e.workId ?? '') ?? null })), poll: pollRow ? await pollView(viewer, req, pollRow, c.mine) : null };
  });

  async function pollView(viewer: string, req: FastifyRequest, p: typeof polls.$inferSelect, owner: boolean) {
    const rows = await db.select({ id: works.id, title: shownTitle(req.lang), year: works.year, poster: works.posterPath }).from(works).where(inArray(works.id, p.works));
    const votes = await db.query.pollVotes.findMany({ where: eq(pollVotes.pollId, p.id) });
    const my = votes.find((v) => v.userId === viewer)?.workId ?? null;
    const over = p.endsAt.getTime() <= Date.now();
    const show = over || !!my || owner; // до своего голоса чужие не показываем: не подталкиваем
    return {
      id: p.id, endsAt: p.endsAt, over, my, total: votes.length,
      options: p.works.flatMap((id) => rows.find((r) => r.id === id) ?? []).map((r) => ({ ...r, n: show ? votes.filter((v) => v.workId === r.id).length : null })),
    };
  }

  app.put('/clubs/:id/member', async (req) => {
    const { viewer, c } = await club(req);
    await db.insert(clubMembers).values({ clubId: c.id, userId: viewer }).onConflictDoNothing();
    return { ok: true };
  });
  app.delete('/clubs/:id/member', async (req) => {
    const { viewer, c } = await club(req);
    await db.delete(clubMembers).where(and(eq(clubMembers.clubId, c.id), eq(clubMembers.userId, viewer)));
    return { ok: true };
  });

  app.post('/clubs/:id/polls', async (req) => {
    const { c } = await own(req);
    const b = z.object({ works: z.array(z.string().uuid()).min(3).max(5).refine((x) => new Set(x).size === x.length), days: z.number().int().min(1).max(14) }).parse(req.body);
    if ((await db.$count(works, and(inArray(works.id, b.works), eq(works.kind, 'film')))) !== b.works.length) throw new ApiError(404, 'work', 'Не нашли этот фильм');
    if (await db.$count(polls, and(eq(polls.clubId, c.id), sql`${polls.endsAt} > now()`))) throw new ApiError(409, 'poll', 'Одно голосование уже идёт');
    await db.insert(polls).values({ clubId: c.id, works: b.works, endsAt: new Date(Date.now() + b.days * 86_400_000) });
    const members = await db.select({ tgId: users.tgId, lang: users.lang, groups: users.notificationGroups }).from(clubMembers).innerJoin(users, eq(users.id, clubMembers.userId))
      .where(and(eq(clubMembers.clubId, c.id), sql`${users.deletedAt} is null and ${users.id} <> ${c.ownerId}`)).limit(500);
    const ask = members.filter((m) => m.groups?.events !== false);
    for (let i = 0; i < ask.length; i += 20) await Promise.all(ask.slice(i, i + 20).map((m) => bot?.people(m.tgId, langOf(m.lang), 'poll', c.name, `club_${c.id}`).catch((e) => req.log.warn(cleanMessage(e)))));
    return { ok: true };
  });

  // Голосуют участники. Передумать можно до конца
  app.put('/polls/:id/vote', async (req) => {
    const viewer = requireUser(req);
    const { workId } = z.object({ workId: z.string().uuid().nullable() }).parse(req.body);
    const p = await db.query.polls.findFirst({ where: eq(polls.id, idOf(req)) });
    const c = p && (await clubsWhere(viewer, sql`c.id = ${p.clubId}`))[0];
    if (!p || !c || (workId && !p.works.includes(workId))) throw new ApiError(404, 'poll', 'Этого голосования нет');
    if (!c.joined) throw new ApiError(403, 'member', 'Сначала вступи в клуб');
    if (p.endsAt.getTime() <= Date.now()) throw new ApiError(409, 'over', 'Голосование закончилось');
    if (workId) await db.insert(pollVotes).values({ pollId: p.id, userId: viewer, workId }).onConflictDoUpdate({ target: [pollVotes.pollId, pollVotes.userId], set: { workId } });
    else await db.delete(pollVotes).where(and(eq(pollVotes.pollId, p.id), eq(pollVotes.userId, viewer)));
    return pollView(viewer, req, p, c.mine);
  });
  app.post('/polls/:id/close', async (req) => {
    const p = await db.query.polls.findFirst({ where: eq(polls.id, idOf(req)) });
    if (!p) throw new ApiError(404, 'poll', 'Этого голосования нет');
    await own(req, p.clubId);
    await db.update(polls).set({ endsAt: new Date() }).where(and(eq(polls.id, p.id), sql`${polls.endsAt} > now()`));
    return { ok: true };
  });
}
