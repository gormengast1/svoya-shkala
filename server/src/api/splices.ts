import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import type { PeopleNews } from '../bot/bots.ts';
import { entries, spliceMoves, splices, users, works } from '../db/schema.ts';
import { PAIR_CODE } from '../domain/pairs.ts';
import { cleanHandle } from '../domain/people.ts';
import { glue, peopleOf, SPLICE_DAYS, SPLICE_USES, usesOf, type SpliceFilm } from '../domain/splice.ts';
import { cleanMessage } from '../services/faults.ts';
import { kept, mineAmong, personOf } from '../services/filmFacts.ts';
import { photo, seenBy } from '../services/people.ts';
import { langOf, type Lang } from '../services/titles.ts';

const GAMES = 10; // партий сразу
const HINT_PEOPLE = 12; // больше запросов к TMDB ради подсказки не делаем
const first = (name: string) => name.trim().split(/\s+/)[0]!;
type Game = typeof splices.$inferSelect;

export async function spliceRoutes(app: FastifyInstance, { db, tmdb, bot }: Deps) {
  const filmOf = (id: number): Promise<SpliceFilm> => kept(db, `splice:${id}`, async () => {
    const [ru, en] = await Promise.all([tmdb.movie(id, 'ru-RU'), tmdb.movie(id, 'en-US')]) as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    return { id, ru: ru!.title, en: en!.title, year: Number(String(ru!.release_date ?? '').slice(0, 4)) || null, poster: ru!.poster_path ?? null, people: peopleOf(ru!, en!) };
  });
  const filmBody = (req: FastifyRequest) => z.object({ film: z.number().int().positive().max(2 ** 31 - 1) }).parse(req.body).film;
  const ask = (id: number) => filmOf(id).catch((e: unknown) => {
    if (e instanceof Error && e.message.startsWith('TMDB 404')) throw new ApiError(404, 'work', 'Не нашли этот фильм');
    req503(e);
  }) as Promise<SpliceFilm>;
  const req503 = (e: unknown) => {
    app.log.warn(cleanMessage(e));
    throw new ApiError(503, 'tmdb', 'База фильмов не ответила. Попробуй ещё раз, ход остаётся у тебя');
  };

  // Три дня тишины: закрываем без победителя. Отдельной задачи не нужно, партию всё равно кто-то откроет
  const expire = (userId: string) => {
    const old = new Date(Date.now() - SPLICE_DAYS * 86_400_000);
    const mine = or(eq(splices.ownerId, userId), eq(splices.guestId, userId));
    return Promise.all([
      db.update(splices).set({ state: 'done', closed: 'quiet' }).where(and(mine, eq(splices.state, 'playing'), lt(splices.movedAt, old))),
      db.delete(splices).where(and(eq(splices.ownerId, userId), eq(splices.state, 'waiting'), lt(splices.movedAt, old))),
    ]);
  };

  // Партию видят двое. Удалился или заблокировал: партии нет
  async function find(req: FastifyRequest) {
    const me = requireUser(req);
    const { code } = z.object({ code: z.string().regex(PAIR_CODE) }).parse(req.params);
    await expire(me);
    const g = await db.query.splices.findFirst({ where: eq(splices.code, code) });
    const missing = () => new ApiError(404, 'splice', 'Этой партии больше нет');
    if (!g || (g.state === 'waiting' && g.movedAt.getTime() < Date.now() - SPLICE_DAYS * 86_400_000)) throw missing();
    const invited = g.state === 'waiting' && g.ownerId !== me;
    if (!invited && g.ownerId !== me && g.guestId !== me) throw new ApiError(403, 'splice-full', 'По этой ссылке уже играют двое');
    const otherId = g.ownerId === me ? g.guestId : g.ownerId;
    const other = otherId ? (await db.execute<{ id: string; name: string; tgId: string; lang: string; off: boolean }>(sql`
      select u.id, u.name, u.tg_id as "tgId", u.lang, coalesce((u.notification_groups->>'people')::boolean, true) = false as off from users u where u.id = ${otherId} and u.deleted_at is null
        and not exists (select 1 from blocks b where (b.blocker_id = ${me} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${me}))`)).rows[0] : null;
    if (otherId && !other) throw missing();
    return { me, g, other, invited, owner: g.ownerId === me };
  }
  type Found = Awaited<ReturnType<typeof find>>;

  async function tell(req: FastifyRequest, x: Pick<Found, 'me' | 'other' | 'g'>, kind: PeopleNews) {
    if (!x.other || x.other.off) return;
    const me = await db.query.users.findFirst({ where: eq(users.id, x.me) });
    await bot?.people(Number(x.other.tgId), langOf(x.other.lang), kind, first(me!.name), `splice_${x.g.code}`).catch((e) => req.log.warn(cleanMessage(e)));
  }

  const nameIn = (lang: Lang, f: { ru: string; en: string }) => (lang === 'en' ? f.en : f.ru);
  async function view(x: Found, lang: Lang) {
    const g = (await db.query.splices.findFirst({ where: eq(splices.code, x.g.code) }))!;
    const moves = await db.query.spliceMoves.findMany({ where: eq(spliceMoves.code, g.code), orderBy: asc(spliceMoves.n) });
    const mine = await mineAmong(db, x.me, moves.map((m) => m.tmdbId));
    const times = new Map<number, number>();
    const hint = x.owner ? g.ownerHint : g.guestHint;
    const waiting = g.state === 'waiting' && x.owner;
    return {
      code: g.code,
      state: x.invited && g.state === 'waiting' ? 'invited' as const : g.state,
      name: x.other ? first(x.other.name) : null,
      myTurn: g.state === 'playing' && g.ownerTurn === x.owner,
      until: new Date(g.movedAt.getTime() + SPLICE_DAYS * 86_400_000).toISOString(),
      closed: g.closed,
      hint: !hint, // ещё не брал
      hinted: hint && hint.n === moves.length && !x.invited ? await Promise.all(hint.films.map(async (id) => brief(await filmOf(id), lang))) : null,
      link: waiting ? await bot?.link(`splice_${g.code}`).catch(() => null) ?? null : null,
      moves: moves.map((m) => {
        const via = m.viaId == null ? null : m.film.people.find((p) => p.id === m.viaId)!;
        if (via) times.set(via.id, (times.get(via.id) ?? 0) + 1);
        return { ...brief(m.film, lang), mine: m.byOwner === x.owner, seen: mine.has(m.tmdbId), via: via && { name: nameIn(lang, via), job: via.job, times: times.get(via.id)! } };
      }),
      uses: SPLICE_USES,
    };
  }
  const brief = (f: SpliceFilm, lang: Lang) => ({ tmdbId: f.id, title: nameIn(lang, f), year: f.year, poster: f.poster });

  app.get('/splices', async (req) => {
    const me = requireUser(req);
    await expire(me);
    const r = await db.execute<{ code: string; state: Game['state']; name: string | null; turn: boolean; n: number; film: SpliceFilm; at: string }>(sql`
      select s.code, s.state, split_part(u.name, ' ', 1) as name, s.state = 'playing' and s.owner_turn = (s.owner_id = ${me}) as turn, s.moved_at as at, m.n + 1 as n, m.film
      from splices s left join users u on u.id = case when s.owner_id = ${me} then s.guest_id else s.owner_id end
      join lateral (select n, film from splice_moves m where m.code = s.code order by n desc limit 1) m on true
      where (s.owner_id = ${me} or s.guest_id = ${me}) and (u.id is null or (u.deleted_at is null
        and not exists (select 1 from blocks b where (b.blocker_id = ${me} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${me}))))
        and (s.state <> 'waiting' or u.id is null)
      order by s.state = 'done', turn desc, s.moved_at desc limit 40`);
    return { items: r.rows.map(({ film, ...g }) => ({ ...g, last: brief(film, req.lang) })) };
  });

  // С кем можно играть сразу, без ссылки: подписаны друг на друга
  app.get('/splices/rivals', async (req) => {
    const me = requireUser(req);
    const r = await db.execute<{ handle: string; name: string; photo: string | null }>(sql`
      select u.handle, u.name, ${photo} as photo from users u where u.id <> ${me} and u.handle is not null and ${seenBy(me)}
        and exists (select 1 from follows f where f.follower_id = ${me} and f.followee_id = u.id) and exists (select 1 from follows f where f.follower_id = u.id and f.followee_id = ${me})
      order by u.name limit 50`);
    return { items: r.rows };
  });

  // Начать: назвать первый фильм. С handle играем сразу, без него получаем ссылку
  app.post('/splices', async (req) => {
    const me = requireUser(req);
    const film = filmBody(req);
    const { handle } = z.object({ handle: z.string().max(40).optional() }).parse(req.body);
    await expire(me);
    if ((await db.$count(splices, and(or(eq(splices.ownerId, me), eq(splices.guestId, me)), inArray(splices.state, ['waiting', 'playing'])))) >= GAMES) throw new ApiError(429, 'too-many', 'Сразу можно вести десять партий. Закончи одну из них');
    let guestId: string | null = null;
    if (handle !== undefined) {
      const r = await db.execute<{ id: string }>(sql`select u.id from users u where u.handle = ${cleanHandle(handle)} and u.id <> ${me} and ${seenBy(me)}
        and exists (select 1 from follows f where f.follower_id = ${me} and f.followee_id = u.id) and exists (select 1 from follows f where f.follower_id = u.id and f.followee_id = ${me})`);
      if (!r.rows[0]) throw new ApiError(404, 'person', 'Позвать сразу можно того, с кем вы подписаны друг на друга');
      guestId = r.rows[0].id;
    }
    const f = await ask(film);
    if (!f.people.length) throw new ApiError(409, 'no-people', 'Про этот фильм база не знает ни одного имени. Возьми другой');
    const code = randomBytes(16).toString('base64url');
    await db.transaction(async (tx) => {
      await tx.insert(splices).values({ code, ownerId: me, guestId, state: guestId ? 'playing' : 'waiting' });
      await tx.insert(spliceMoves).values({ code, n: 0, byOwner: true, film: f, tmdbId: f.id });
    });
    const x = await find(Object.assign(Object.create(req), { params: { code } }));
    if (guestId) await tell(req, x, 'spliceTurn');
    return view(x, req.lang);
  });

  app.get('/splices/:code', async (req) => view(await find(req), req.lang));

  app.post('/splices/:code/join', async (req) => {
    const x = await find(req);
    if (!x.invited) return view(x, req.lang);
    const [joined] = await db.update(splices).set({ guestId: x.me, state: 'playing', movedAt: new Date() }).where(and(eq(splices.code, x.g.code), eq(splices.state, 'waiting'))).returning();
    if (joined) await tell(req, x, 'spliceJoined');
    return view(await find(req), req.lang);
  });

  // Неверный фильм ход не отнимает
  app.post('/splices/:code/moves', async (req) => {
    const x = await find(req);
    const film = filmBody(req);
    const next = await ask(film);
    await db.transaction(async (tx) => {
      const [g] = await tx.select().from(splices).where(eq(splices.code, x.g.code)).for('update');
      if (g?.state !== 'playing') throw new ApiError(409, 'over', 'Партия уже закончена');
      if (g.ownerTurn !== x.owner) throw new ApiError(409, 'not-turn', 'Сейчас ходит другой');
      const moves = await tx.query.spliceMoves.findMany({ where: eq(spliceMoves.code, g.code), orderBy: asc(spliceMoves.n) });
      if (moves.some((m) => m.tmdbId === film)) throw new ApiError(409, 'again', 'Этот фильм в партии уже был');
      const r = glue(moves.at(-1)!.film, next, usesOf(moves.map((m) => m.viaId)));
      if (!r.ok) throw new ApiError(409, r.why, r.why === 'none' ? 'Общего человека не нашли. Ход остаётся у тебя' : 'Общих людей уже склеили по три раза. Возьми другой фильм');
      await tx.insert(spliceMoves).values({ code: g.code, n: moves.length, byOwner: x.owner, film: next, tmdbId: film, viaId: r.via });
      await tx.update(splices).set({ ownerTurn: !x.owner, movedAt: new Date() }).where(eq(splices.code, g.code));
    });
    await tell(req, x, 'spliceTurn');
    return view(x, req.lang);
  });

  // Подсказка: до трёх фильмов из своего дневника, которые сюда подходят. Не нашлось: не тратится
  app.post('/splices/:code/hint', async (req) => {
    const x = await find(req);
    if (x.g.state !== 'playing' || x.g.ownerTurn !== x.owner) throw new ApiError(409, 'not-turn', 'Сейчас ходит другой');
    if (x.owner ? x.g.ownerHint : x.g.guestHint) throw new ApiError(409, 'hint-used', 'Подсказка в партии одна');
    const moves = await db.query.spliceMoves.findMany({ where: eq(spliceMoves.code, x.g.code), orderBy: asc(spliceMoves.n) });
    const uses = usesOf(moves.map((m) => m.viaId));
    const was = new Set(moves.map((m) => m.tmdbId));
    const seen = new Set((await db.selectDistinct({ id: works.tmdbId }).from(entries).innerJoin(works, eq(works.id, entries.workId)).where(and(eq(entries.userId, x.me), eq(works.kind, 'film')))).map((w) => w.id));
    const people = moves.at(-1)!.film.people.filter((p) => (uses.get(p.id) ?? 0) < SPLICE_USES).slice(0, HINT_PEOPLE);
    const found = await Promise.all(people.map((p) => personOf(db, tmdb, p.id, 'ru').then((f) => f.jobs.flatMap((j) => j.films.map((y) => y.tmdbId)), () => [])));
    const fits = [...new Set(found.flat())].filter((id) => seen.has(id) && !was.has(id));
    const films: number[] = [];
    for (const id of fits.slice(0, 8)) {
      if (films.length === 3) break;
      // роль за кадром в игре могла не считаться: предлагаем только то, что точно подойдёт
      const f = await filmOf(id).catch(() => null);
      if (f && glue(moves.at(-1)!.film, f, uses).ok) films.push(id);
    }
    if (!films.length) throw new ApiError(404, 'no-hint', 'В твоём дневнике подходящих фильмов нет. Подсказка остаётся');
    const hint = { n: moves.length, films };
    await db.update(splices).set(x.owner ? { ownerHint: hint } : { guestHint: hint }).where(eq(splices.code, x.g.code));
    return view(x, req.lang);
  });

  // Закончить может любой из двоих. Проигравших нет: итог — собранная плёнка
  app.post('/splices/:code/end', async (req) => {
    const x = await find(req);
    if (x.g.state === 'waiting' && x.owner) {
      await db.delete(splices).where(and(eq(splices.code, x.g.code), eq(splices.state, 'waiting')));
      return { ok: true };
    }
    const [done] = x.invited ? [] : await db.update(splices).set({ state: 'done', closed: 'end', movedAt: new Date() }).where(and(eq(splices.code, x.g.code), eq(splices.state, 'playing'))).returning();
    if (done) await tell(req, x, 'spliceEnd');
    return { ok: true };
  });
}
