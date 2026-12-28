import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { pairs, users, userWorks, works } from '../db/schema.ts';
import { PAIR_CODE, PAIR_FILMS, PAIR_HOURS, pairOrder } from '../domain/pairs.ts';
import { cleanMessage } from '../services/faults.ts';
import { langOf, shownTitle } from '../services/titles.ts';

const PER_DAY = 20;
const alive = () => gt(pairs.createdAt, new Date(Date.now() - PAIR_HOURS * 3_600_000));
const first = (name: string) => name.trim().split(/\s+/)[0]!;

// Выбор вдвоём. Второй видит только общее: фильм, который есть у одного, не показываем ни одному.
export async function pairRoutes(app: FastifyInstance, { db, bot }: Deps) {
  const find = async (code: string) => {
    const pair = await db.query.pairs.findFirst({ where: and(eq(pairs.code, code), alive()) });
    const people = pair ? await db.query.users.findMany({ where: and(inArray(users.id, [pair.ownerId, pair.guestId ?? pair.ownerId]), isNull(users.deletedAt)) }) : [];
    const owner = people.find((u) => u.id === pair?.ownerId);
    const guest = people.find((u) => u.id === pair?.guestId) ?? null;
    // удалился один из двоих: показывать его список уже нельзя
    if (!pair || !owner || (pair.guestId && !guest)) throw new ApiError(404, 'pair', 'Ссылка больше не работает. Попроси новую');
    return { pair, owner, guest };
  };
  const codeOf = (params: unknown) => z.object({ code: z.string().regex(PAIR_CODE) }).parse(params).code;

  async function view(code: string, userId: string, lang: ReturnType<typeof langOf>) {
    const { pair, owner, guest } = await find(code);
    if (!guest) return { state: userId === owner.id ? ('waiting' as const) : ('invited' as const), name: first(owner.name) };
    if (userId !== owner.id && userId !== guest.id) throw new ApiError(403, 'pair-full', 'По этой ссылке уже выбирают двое');
    const both = await db
      .select({ id: userWorks.workId })
      .from(userWorks)
      .innerJoin(works, eq(works.id, userWorks.workId))
      .where(and(inArray(userWorks.userId, [owner.id, guest.id]), eq(userWorks.status, 'want'), eq(works.kind, 'film')))
      .groupBy(userWorks.workId)
      .having(sql`count(*) = 2`);
    const ids = pairOrder(pair.code, both.map((x) => x.id)).slice(0, PAIR_FILMS);
    const rows = ids.length
      ? await db.select({ id: works.id, title: shownTitle(lang), year: works.year, poster: works.posterPath, runtime: works.runtimeMin, directors: works.directors, genres: works.genres }).from(works).where(inArray(works.id, ids))
      : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    return { state: 'ready' as const, name: first(userId === owner.id ? guest.name : owner.name), total: both.length, films: ids.map((id) => byId.get(id)!) };
  }

  app.post('/pairs', async (req) => {
    const userId = requireUser(req);
    await db.delete(pairs).where(lt(pairs.createdAt, new Date(Date.now() - PAIR_HOURS * 3_600_000)));
    // ссылку уже дал, но по ней не пришли: вторую не плодим
    const open = await db.query.pairs.findFirst({ where: and(eq(pairs.ownerId, userId), isNull(pairs.guestId), alive()), orderBy: desc(pairs.createdAt) });
    if (!open && (await db.$count(pairs, eq(pairs.ownerId, userId))) >= PER_DAY) throw new ApiError(429, 'too-many', 'На сегодня ссылок хватит, продолжи завтра');
    const code = open?.code ?? randomBytes(16).toString('base64url');
    if (!open) await db.insert(pairs).values({ code, ownerId: userId });
    const link = await bot?.link(`pair_${code}`);
    if (!link) throw new ApiError(503, 'bot', 'Ссылка не получилась. Попробуй ещё раз');
    return { code, link };
  });

  app.get('/pairs/:code', async (req) => view(codeOf(req.params), requireUser(req), req.lang));

  // Согласие второго: только после него видно общее
  app.post('/pairs/:code/join', async (req) => {
    const userId = requireUser(req);
    const code = codeOf(req.params);
    const { owner } = await find(code);
    if (owner.id !== userId) {
      const [joined] = await db.update(pairs).set({ guestId: userId }).where(and(eq(pairs.code, code), isNull(pairs.guestId), alive())).returning();
      const me = joined && (await db.query.users.findFirst({ where: eq(users.id, userId) }));
      // не дошло сообщение: экран первого обновится сам
      if (me) await bot?.pairJoined(owner.tgId, first(me.name), code, langOf(owner.lang)).catch((e) => req.log.warn(cleanMessage(e)));
    }
    return view(code, userId, req.lang);
  });
}
