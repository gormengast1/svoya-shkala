import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { blocks, comments, follows, lists, notices, reports, reviewLikes, reviews, users } from '../db/schema.ts';
import { computeMatch, type RatedWork } from '../domain/match.ts';
import { BIO, cleanHandle, COMMENT, goodHandle, MATCH_COMMON } from '../domain/people.ts';
import { SPLICE_DAYS } from '../domain/splice.ts';
import { emptyCounts, percentile, stepIndex } from '../domain/scale.ts';
import { cleanMessage } from '../services/faults.ts';
import { getFavorites } from '../services/favorites.ts';
import { cards, photo, seenBy, shared, type Person } from '../services/people.ts';
import { toss } from '../services/trash.ts';
import { fromRating2 } from '../services/scaleStore.ts';
import { listSeenBy, listsWhere } from './lists.ts';
import { langOf, shownTitle } from '../services/titles.ts';

const PAGE = 20;
const DAY = { comments: 100, follows: 200, reports: 20 };
const HIDE_AT = 3; // столько разных жалоб убирают текст до решения автора
const today = () => new Date(Date.now() - 86_400_000);

type Social = { handle: string | null; name: string; bio: string | null; photo: string | null; hasPhoto: boolean; showPhoto: boolean; open: boolean; muted: boolean; notify: boolean; followers: number; following: number; unseen: number; people: boolean; events: boolean; turns: number; dating: boolean };
type Listed = Person & { films: number; follow: boolean; common?: number };

// Соцсеть: открытые профили, подписки в одну сторону, лента, лайки и ответы на рецензии.
// Пока человек сам не открыл профиль, его не видит никто, и сам он только читает.
export async function peopleRoutes(app: FastifyInstance, { db, config, bot }: Deps) {
  const offsetOf = (req: FastifyRequest) => z.object({ offset: z.coerce.number().int().min(0).max(100_000).default(0) }).parse(req.query).offset;
  const page = <T>(items: T[], offset: number, size = PAGE) => ({ items, next: items.length === size ? offset + size : null });
  const uuidOf = (req: FastifyRequest) => z.object({ id: z.string().uuid() }).parse(req.params).id;

  async function person(req: FastifyRequest) {
    const viewer = requireUser(req);
    const handle = cleanHandle(z.object({ handle: z.string().max(40) }).parse(req.params).handle);
    const r = await db.execute<Person & { id: string; bio: string | null; tgId: number }>(sql`
      select u.id, u.handle, u.name, u.bio, ${photo} as photo from users u where u.handle = ${handle} and ${seenBy(viewer)}`);
    if (!r.rows[0]) throw new ApiError(404, 'person', 'Такого профиля нет, или он закрыт');
    return { viewer, who: r.rows[0] };
  }

  // Подписаться, похвалить, ответить может тот, кого самого видно
  async function requireOpen(req: FastifyRequest) {
    const id = requireUser(req);
    const u = await db.query.users.findFirst({ where: eq(users.id, id) });
    if (u?.mutedAt) throw new ApiError(403, 'muted', 'Профиль закрыт из-за жалоб. Напиши автору приложения, если это ошибка');
    if (!u?.openedAt || !u.handle) throw new ApiError(403, 'not-open', 'Сначала открой свой профиль');
    return u;
  }

  // Уведомление в приложении. Бот пишет, только если человек уже видел прошлые: иначе сыпал бы сообщениями
  async function tell(req: FastifyRequest, to: string, actor: { id: string; name: string }, kind: 'follow' | 'like' | 'comment', key: string, ref: { reviewId?: string; commentId?: string } = {}) {
    if (to === actor.id) return;
    const [added] = await db.insert(notices).values({ userId: to, actorId: actor.id, kind, key, ...ref }).onConflictDoNothing().returning();
    if (!added || kind === 'like') return;
    const u = await db.query.users.findFirst({ where: eq(users.id, to) });
    const waiting = await db.$count(notices, and(eq(notices.userId, to), eq(notices.seen, false), sql`${notices.kind} <> 'like'`));
    if (!u || u.deletedAt || u.notificationGroups?.social === false || waiting > 1) return;
    await bot?.social(u.tgId, langOf(u.lang), kind, actor.name).catch((e) => req.log.warn(cleanMessage(e)));
  }

  async function social(id: string): Promise<Social> {
    const r = await db.execute<Social & Record<string, unknown>>(sql`
      select u.handle, u.name, u.bio, u.photo_url as photo, u.photo_url is not null as "hasPhoto", u.show_photo as "showPhoto",
        u.opened_at is not null as open, u.muted_at is not null as muted, coalesce((u.notification_groups->>'social')::boolean, true) as notify, coalesce((u.notification_groups->>'works')::boolean, true) as remind,
        coalesce((u.notification_groups->>'people')::boolean, true) as people, coalesce((u.notification_groups->>'events')::boolean, true) as events,
        (select count(*)::int from splices s join users o on o.id = case when s.owner_id = u.id then s.guest_id else s.owner_id end
          where s.state = 'playing' and s.moved_at > now() - make_interval(days => ${SPLICE_DAYS}) and ((s.owner_id = u.id and s.owner_turn) or (s.guest_id = u.id and not s.owner_turn)) and o.deleted_at is null
            and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_id = o.id) or (b.blocker_id = o.id and b.blocked_id = u.id))) as turns,
        ${followCount('followers', id)} as followers, ${followCount('following', id)} as following,
        (select count(*)::int from notices n where n.user_id = u.id and not n.seen) as unseen
      from users u where u.id = ${id}`);
    return { ...r.rows[0]!, dating: config.PEOPLE === 'on' && !!config.ADMIN_TG_ID };
  }

  // Считаем тех, кого смотрящий увидит в списке
  const followCount = (side: 'followers' | 'following', of: string, viewer = of) => side === 'followers'
    ? sql`(select count(*)::int from follows f join users u on u.id = f.follower_id where f.followee_id = ${of} and ${seenBy(viewer)})`
    : sql`(select count(*)::int from follows f join users u on u.id = f.followee_id where f.follower_id = ${of} and ${seenBy(viewer)})`;
  const filmCount = sql`(select count(distinct e.work_id)::int from entries e join works w on w.id = e.work_id where e.user_id = u.id and w.kind = 'film' and ${shared})`;
  const isFollowed = (viewer: string) => sql`exists (select 1 from follows f where f.follower_id = ${viewer} and f.followee_id = u.id)`;

  app.get('/me/social', async (req) => social(requireUser(req)));

  app.put('/me/social', async (req) => {
    const id = requireUser(req);
    const b = z
      .object({
        handle: z.string().max(40).transform(cleanHandle).optional(),
        name: z.string().trim().min(1).max(40).optional(),
        bio: z.string().trim().max(BIO).optional(),
        showPhoto: z.boolean().optional(),
        notify: z.boolean().optional(),
        remind: z.boolean().optional(),
        people: z.boolean().optional(),
        events: z.boolean().optional(),
        open: z.boolean().optional(),
      })
      .parse(req.body);
    const u = await db.query.users.findFirst({ where: eq(users.id, id) });
    if (!u) throw new ApiError(404, 'user', 'Аккаунт удалён');
    if (b.handle !== undefined && !goodHandle(b.handle)) throw new ApiError(400, 'handle', 'Имя профиля: от 3 до 20 знаков, латиница, цифры и _, первая буква');
    if (b.open) {
      if (u.mutedAt) throw new ApiError(403, 'muted', 'Профиль закрыт из-за жалоб. Напиши автору приложения, если это ошибка');
      // жалобы разбирает автор в боте: некому разбирать — никого не открываем
      if (!config.ADMIN_TG_ID) throw new ApiError(503, 'social-off', 'Открытые профили пока выключены');
      if (!(b.handle ?? u.handle)) throw new ApiError(400, 'handle', 'Придумай имя профиля');
    }
    const { open, notify, remind, people, events, ...own } = b;
    try {
      await db.update(users).set({
        ...own,
        ...(open === undefined ? {} : { openedAt: open ? (u.openedAt ?? new Date()) : null }),
        ...([notify, remind, people, events].every((x) => x === undefined) ? {} : { notificationGroups: {
          social: notify ?? u.notificationGroups?.social ?? true, works: remind ?? u.notificationGroups?.works ?? true,
          people: people ?? u.notificationGroups?.people ?? true, events: events ?? u.notificationGroups?.events ?? true,
        } }),
        name: b.name ?? u.name,
      }).where(eq(users.id, id));
    } catch (e) {
      if (((e as Error).cause as { code?: unknown } | undefined)?.code === '23505') throw new ApiError(409, 'handle-taken', 'Это имя уже занято');
      throw e;
    }
    return social(id);
  });

  app.get('/me/social/link', async (req) => {
    const u = await requireOpen(req);
    const link = await bot?.link(`u_${u.handle}`);
    if (!link) throw new ApiError(503, 'bot', 'Ссылка не получилась. Попробуй ещё раз');
    return { link };
  });

  // Поиск людей; без запроса — те, с кем больше всего похожих оценок
  app.get('/people', async (req) => {
    const viewer = requireUser(req);
    const q = z.object({ q: z.string().max(60).default('') }).parse(req.query).q.trim().replace(/^@/, '').toLowerCase().replace(/[\\%_]/g, '\\$&');
    const r = await db.execute<Listed & Record<string, unknown>>(q
      ? sql`select u.handle, u.name, ${photo} as photo, ${filmCount} as films, ${isFollowed(viewer)} as follow from users u
          where u.id <> ${viewer} and ${seenBy(viewer)} and (u.handle like ${`${q}%`} or lower(u.name) like ${`%${q}%`})
          order by u.handle = ${q} desc, films desc, u.handle limit 30`
      : sql`with last as (
            select distinct on (e.user_id, e.work_id) e.user_id, e.work_id, e.rating2 from entries e join works w on w.id = e.work_id
            where e.rating2 is not null and w.kind = 'film' and ${shared} order by e.user_id, e.work_id, e.watched_on desc nulls last, e.created_at desc),
          near as (select b.user_id, count(*)::int as common, avg(abs(a.rating2 - b.rating2)) as apart from last a join last b on b.work_id = a.work_id and b.user_id <> a.user_id
            where a.user_id = ${viewer} group by b.user_id)
          select u.handle, u.name, ${photo} as photo, ${filmCount} as films, ${isFollowed(viewer)} as follow, coalesce(n.common, 0) as common
          from users u left join near n on n.user_id = u.id
          where u.id <> ${viewer} and ${seenBy(viewer)}
          order by follow, coalesce((9 - n.apart) * least(n.common, ${MATCH_COMMON}), 0) desc, films desc, u.handle limit 30`);
    return { items: r.rows };
  });

  app.get('/people/:handle', async (req) => {
    const { viewer, who } = await person(req);
    const mine = who.id === viewer;
    const [counts, favorites, bars] = await Promise.all([
      db.execute<{ films: number; year: number; reviews: number; lists: number; followers: number; following: number; follow: boolean; back: boolean }>(sql`
        select count(distinct e.work_id) filter (where w.kind = 'film')::int as films,
          count(distinct e.work_id) filter (where w.kind = 'film' and extract(year from e.watched_on) = extract(year from (now() at time zone 'Asia/Tashkent')))::int as year,
          count(r.id)::int as reviews,
          (select count(*)::int from lists l where l.owner_id = ${who.id} and l.kind = 'own' and not l.hidden and l.removed_at is null and l.deleted_at is null) as lists,
          ${followCount('followers', who.id, viewer)} as followers, ${followCount('following', who.id, viewer)} as following,
          exists (select 1 from follows f where f.follower_id = ${viewer} and f.followee_id = ${who.id}) as follow,
          exists (select 1 from follows f where f.follower_id = ${who.id} and f.followee_id = ${viewer}) as back
        from entries e join works w on w.id = e.work_id left join reviews r on r.entry_id = e.id and not r.draft and r.removed_at is null
        where e.user_id = ${who.id} and ${shared}`),
      getFavorites(db, who.id, req.lang),
      ratedOf(who.id),
    ]);
    // любимый фильм мог стоять только в записи «только я»: другим его не показываем
    const visible = new Set((await db.execute<{ id: string }>(sql`select distinct e.work_id as id from entries e join works w on w.id = e.work_id where e.user_id = ${who.id} and ${shared}`)).rows.map((x) => x.id));
    const scale = countsOf(bars);
    return {
      handle: who.handle, name: who.name, photo: who.photo, bio: who.bio, mine,
      ...counts.rows[0]!, favorites: favorites.filter((f) => visible.has(f.id)), scale,
      match: mine ? null : await matchOf(viewer, bars, req.lang),
    };
  });

  async function ratedOf(userId: string, all = false) {
    const r = await db.execute<{ id: string; rating2: number }>(sql`
      select distinct on (e.work_id) e.work_id as id, e.rating2 from entries e join works w on w.id = e.work_id
      where e.user_id = ${userId} and w.kind = 'film' and e.rating2 is not null and e.unfinished_at_min is null and ${all ? sql`true` : shared}
      order by e.work_id, e.watched_on desc nulls last, e.created_at desc`);
    return r.rows.map((x) => ({ workId: x.id, rating: fromRating2(x.rating2)! }));
  }
  function countsOf(rated: { rating: number }[]) {
    const c = emptyCounts();
    for (const x of rated) c[stepIndex(x.rating)]! += 1;
    return c;
  }
  const placed = (rated: { workId: string; rating: number }[]): RatedWork[] => {
    const c = countsOf(rated);
    return rated.map((x) => ({ ...x, percentile: percentile(c, x.rating) }));
  };

  // Близость вкуса: от 20 общих фильмов, крайние оценки весят больше (domain/match.ts)
  async function matchOf(viewer: string, theirs: { workId: string; rating: number }[], lang: ReturnType<typeof langOf>) {
    const mine = await ratedOf(viewer, true);
    const has = new Set(theirs.map((x) => x.workId));
    const common = mine.filter((x) => has.has(x.workId)).length;
    const m = common >= MATCH_COMMON ? computeMatch({ a: placed(mine), b: placed(theirs), ratersCount: () => 1, minRatings: MATCH_COMMON }) : null;
    if (!m) return { common, need: MATCH_COMMON, percent: null, loved: [], dispute: null };
    const loved = m.reasons.flatMap((r) => (r.kind === 'both-loved' ? r.workIds : []));
    const d = m.biggestDisagreement;
    const ids = [...loved, ...(d ? [d.workId] : [])];
    const found = ids.length ? (await db.execute<{ id: string; title: string; year: number | null; poster: string | null }>(sql`
      select w.id, ${shownTitle(lang, 'w')} as title, w.year, w.poster_path as poster from works w where w.id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})`)).rows : [];
    const by = new Map(found.map((w) => [w.id, w]));
    return {
      common, need: MATCH_COMMON, percent: Math.round(m.score * 100), loved: loved.map((i) => by.get(i)!),
      dispute: d && Math.abs(d.a - d.b) >= 1.5 ? { ...by.get(d.workId)!, mine: d.a, theirs: d.b } : null,
    };
  }

  app.get('/people/:handle/diary', async (req) => {
    const { viewer, who } = await person(req);
    const offset = offsetOf(req);
    return page(await cards(db, viewer, req.lang, { where: sql`e.user_id = ${who.id} and ${shared} and e.watched_on is not null`, order: sql`e.watched_on desc, e.created_at desc`, limit: PAGE, offset }), offset);
  });

  app.get('/people/:handle/reviews', async (req) => {
    const { viewer, who } = await person(req);
    const offset = offsetOf(req);
    return page(await cards(db, viewer, req.lang, { where: sql`e.user_id = ${who.id} and ${shared} and r.id is not null`, order: sql`e.watched_on desc nulls last, e.created_at desc`, limit: PAGE, offset }), offset);
  });

  app.get('/people/:handle/films', async (req) => {
    const { who } = await person(req);
    const offset = offsetOf(req);
    const size = 60;
    const r = await db.execute<{ id: string; title: string; year: number | null; poster: string | null; rating2: number | null; liked: boolean }>(sql`
      select w.id, ${shownTitle(req.lang, 'w')} as title, w.year, w.poster_path as poster, s.rating2, s.liked from (
        select e.work_id, max(e.watched_on) as on_, max(e.created_at) as at, bool_or(e.liked) as liked,
          (array_agg(e.rating2 order by e.watched_on desc nulls last, e.created_at desc) filter (where e.rating2 is not null))[1] as rating2
        from entries e join works w on w.id = e.work_id where e.user_id = ${who.id} and w.kind = 'film' and ${shared} group by e.work_id) s
      join works w on w.id = s.work_id order by s.on_ desc nulls last, s.at desc, w.id limit ${size} offset ${offset}`);
    return page(r.rows.map(({ rating2, ...w }) => ({ ...w, rating: fromRating2(rating2) })), offset, size);
  });

  app.get('/people/:handle/lists', async (req) => {
    const { viewer, who } = await person(req);
    // свой профиль здесь такой, каким его видят другие
    return { items: await listsWhere(db, viewer, sql`l.owner_id = ${who.id} and not l.hidden and l.removed_at is null`, 200) };
  });

  app.get('/people/:handle/:side', async (req) => {
    const { viewer, who } = await person(req);
    const { side } = z.object({ side: z.enum(['followers', 'following']) }).parse(req.params);
    const offset = offsetOf(req);
    const [me, other] = side === 'followers' ? [sql`f.followee_id`, sql`f.follower_id`] : [sql`f.follower_id`, sql`f.followee_id`];
    const r = await db.execute<Listed & Record<string, unknown>>(sql`
      select u.handle, u.name, ${photo} as photo, ${filmCount} as films, ${isFollowed(viewer)} as follow, u.id = ${viewer} as mine
      from follows f join users u on u.id = ${other} where ${me} = ${who.id} and u.opened_at is not null and ${seenBy(viewer)}
      order by f.created_at desc, u.id limit ${PAGE} offset ${offset}`);
    return page(r.rows, offset);
  });

  app.put('/people/:handle/follow', async (req) => {
    const me = await requireOpen(req);
    const { who } = await person(req);
    if (who.id === me.id) throw new ApiError(400, 'self', 'На себя подписаться нельзя');
    if ((await db.$count(follows, and(eq(follows.followerId, me.id), gt(follows.createdAt, today())))) >= DAY.follows) throw new ApiError(429, 'too-many', 'На сегодня подписок хватит, продолжи завтра');
    await db.insert(follows).values({ followerId: me.id, followeeId: who.id }).onConflictDoNothing();
    await tell(req, who.id, me, 'follow', `follow:${me.id}`);
    return { ok: true };
  });
  app.delete('/people/:handle/follow', async (req) => {
    const { viewer, who } = await person(req);
    await db.delete(follows).where(and(eq(follows.followerId, viewer), eq(follows.followeeId, who.id)));
    return { ok: true };
  });

  app.put('/people/:handle/block', async (req) => {
    const { viewer, who } = await person(req);
    if (who.id === viewer) throw new ApiError(400, 'self', 'Себя заблокировать нельзя');
    await db.transaction(async (tx) => {
      await tx.insert(blocks).values({ blockerId: viewer, blockedId: who.id }).onConflictDoNothing();
      await tx.delete(follows).where(sql`(${follows.followerId} = ${viewer} and ${follows.followeeId} = ${who.id}) or (${follows.followerId} = ${who.id} and ${follows.followeeId} = ${viewer})`);
    });
    return { ok: true };
  });
  app.get('/me/blocks', async (req) => {
    const r = await db.execute<{ handle: string; name: string }>(sql`select u.handle, u.name from blocks b join users u on u.id = b.blocked_id where b.blocker_id = ${requireUser(req)} and u.handle is not null order by b.created_at desc`);
    return { items: r.rows };
  });
  // Заблокированного обычный поиск профиля не находит, поэтому снимаем по имени напрямую
  app.delete('/me/blocks/:handle', async (req) => {
    const viewer = requireUser(req);
    const { handle } = z.object({ handle: z.string().max(40) }).parse(req.params);
    await db.execute(sql`delete from blocks b using users u where b.blocker_id = ${viewer} and u.id = b.blocked_id and u.handle = ${cleanHandle(handle)}`);
    return { ok: true };
  });

  // Лента: что записали те, на кого подписан. Перенос из Letterboxd сюда не попадает
  app.get('/feed', async (req) => {
    const viewer = requireUser(req);
    const offset = offsetOf(req);
    return page(await cards(db, viewer, req.lang, {
      where: sql`e.source <> 'import' and e.user_id in (select f.followee_id from follows f where f.follower_id = ${viewer})`,
      order: sql`e.created_at desc`, limit: PAGE, offset,
    }), offset);
  });

  // На карточке: последние записи тех, на кого подписан, и рецензии остальных, которые нравятся чаще
  app.get('/works/:id/people', async (req) => {
    const viewer = requireUser(req);
    const id = uuidOf(req);
    const followed = sql`e.user_id in (select f.followee_id from follows f where f.follower_id = ${viewer})`;
    const [friends, popular, inLists] = await Promise.all([
      cards(db, viewer, req.lang, { where: sql`e.work_id = ${id} and ${followed} and not exists (select 1 from entries n where n.user_id = e.user_id and n.work_id = e.work_id and not n.hidden and n.unfinished_at_min is null
        and (coalesce(n.watched_on, '0001-01-01'), n.created_at, n.id) > (coalesce(e.watched_on, '0001-01-01'), e.created_at, e.id))`, order: sql`e.created_at desc`, limit: 30 }),
      cards(db, viewer, req.lang, { where: sql`e.work_id = ${id} and e.user_id <> ${viewer} and r.id is not null`, order: sql`(select count(*) from review_likes l where l.review_id = r.id) desc, r.created_at desc`, limit: 20 }),
      listsWhere(db, viewer, sql`l.owner_id <> ${viewer} and exists (select 1 from list_items i where i.list_id = l.id and i.work_id = ${id})`, 6),
    ]);
    return { friends, reviews: popular, lists: inLists };
  });

  async function reviewOf(req: FastifyRequest) {
    const viewer = requireUser(req);
    const [card] = await cards(db, viewer, req.lang, { where: sql`r.id = ${uuidOf(req)}`, order: sql`e.created_at`, limit: 1 });
    if (!card?.review) throw new ApiError(404, 'review', 'Рецензию убрали, или она закрыта');
    return { viewer, card, review: card.review };
  }
  const ownerOf = async (reviewId: string) => (await db.execute<{ id: string }>(sql`select e.user_id as id from reviews r join entries e on e.id = r.entry_id where r.id = ${reviewId}`)).rows[0]!.id;

  app.get('/reviews/:id', async (req) => {
    const { viewer, card } = await reviewOf(req);
    const r = await db.execute<Person & { id: string; body: string; at: string; mine: boolean }>(sql`
      select c.id, c.body, c.created_at as at, u.handle, u.name, ${photo} as photo, u.id = ${viewer} as mine
      from comments c join users u on u.id = c.user_id where c.review_id = ${card.review!.id} and c.removed_at is null and ${seenBy(viewer)}
      order by c.created_at, c.id limit 500`);
    return { card, comments: r.rows.map(({ handle, name, photo, ...c }) => ({ ...c, who: { handle, name, photo } })) };
  });

  app.put('/reviews/:id/like', async (req) => {
    const me = await requireOpen(req);
    const { review } = await reviewOf(req);
    await db.insert(reviewLikes).values({ reviewId: review.id, userId: me.id }).onConflictDoNothing();
    await tell(req, await ownerOf(review.id), me, 'like', `like:${me.id}:${review.id}`, { reviewId: review.id });
    return { ok: true };
  });
  app.delete('/reviews/:id/like', async (req) => {
    await db.delete(reviewLikes).where(and(eq(reviewLikes.userId, requireUser(req)), eq(reviewLikes.reviewId, uuidOf(req))));
    return { ok: true };
  });

  app.post('/reviews/:id/comments', async (req, reply) => {
    const me = await requireOpen(req);
    const { body } = z.object({ body: z.string().trim().min(1).max(COMMENT) }).parse(req.body);
    const { review } = await reviewOf(req);
    if ((await db.$count(comments, and(eq(comments.userId, me.id), gt(comments.createdAt, today())))) >= DAY.comments) throw new ApiError(429, 'too-many', 'На сегодня ответов хватит, продолжи завтра');
    const [c] = await db.insert(comments).values({ reviewId: review.id, userId: me.id, body }).returning();
    await tell(req, await ownerOf(review.id), me, 'comment', `comment:${c!.id}`, { reviewId: review.id, commentId: c!.id });
    return reply.status(201).send({ id: c!.id });
  });
  // Убрать ответ может тот, кто написал, и хозяин рецензии
  app.delete('/comments/:id', async (req) => {
    const viewer = requireUser(req);
    const r = await db.execute<{ work: string; comment: object }>(sql`delete from comments c using reviews r, entries e where c.id = ${uuidOf(req)} and r.id = c.review_id and e.id = r.entry_id and (c.user_id = ${viewer} or e.user_id = ${viewer}) returning e.work_id as work, to_jsonb(c) as comment`);
    const c = r.rows[0];
    if (!c) throw new ApiError(404, 'comment', 'Ответ не найден');
    return { ok: true, trash: await toss(db, viewer, 'comment', c.work, { comment: c.comment }) };
  });

  app.get('/me/notices', async (req) => {
    const viewer = requireUser(req);
    const r = await db.execute<Person & { kind: string; at: string; seen: boolean; reviewId: string | null; title: string | null; body: string | null; follow: boolean }>(sql`
      select n.kind, n.created_at as at, n.seen, n.review_id as "reviewId", u.handle, u.name, ${photo} as photo, ${isFollowed(viewer)} as follow, c.body,
        (select ${shownTitle(req.lang, 'w')} from reviews r join entries e on e.id = r.entry_id join works w on w.id = e.work_id where r.id = n.review_id) as title
      from notices n join users u on u.id = n.actor_id left join comments c on c.id = n.comment_id
      where n.user_id = ${viewer} and ${seenBy(viewer)} and c.removed_at is null
        and (n.kind <> 'follow' or exists (select 1 from follows f where f.follower_id = n.actor_id and f.followee_id = n.user_id))
        and (n.kind <> 'like' or exists (select 1 from review_likes l where l.review_id = n.review_id and l.user_id = n.actor_id))
      order by n.created_at desc limit 100`);
    return { items: r.rows.map(({ handle, name, photo, ...n }) => ({ ...n, who: { handle, name, photo } })) };
  });
  app.put('/me/notices/seen', async (req) => {
    await db.update(notices).set({ seen: true }).where(and(eq(notices.userId, requireUser(req)), eq(notices.seen, false)));
    return { ok: true };
  });

  // Жалоба уходит автору в бот с кнопками (bot/bots.ts)
  app.post('/people/reports', async (req, reply) => {
    const viewer = requireUser(req);
    const b = z.object({ type: z.enum(['user', 'review', 'comment', 'list']), id: z.string().max(64), reason: z.enum(['spam', 'rude', 'spoiler', 'other']) }).parse(req.body);
    const uuid = b.type === 'user' ? null : z.string().uuid().parse(b.id);
    const found = await db.execute<{ id: string; handle: string | null; text: string | null }>(
      b.type === 'user' ? sql`select u.id::text, u.handle, concat_ws(' · ', u.name, u.bio) as text from users u where u.handle = ${cleanHandle(b.id)} and u.id <> ${viewer} and ${seenBy(viewer)}`
      : b.type === 'review' ? sql`select r.id::text, u.handle, r.body as text from reviews r join entries e on e.id = r.entry_id join works w on w.id = e.work_id join users u on u.id = e.user_id where r.id = ${uuid} and u.id <> ${viewer} and ${shared} and ${seenBy(viewer)}`
      : b.type === 'list' ? sql`select l.id::text, u.handle, concat_ws(' · ', l.title, l.note) as text from lists l join users u on u.id = l.owner_id where l.id = ${uuid} and u.id <> ${viewer} and ${listSeenBy(viewer)}`
      : sql`select c.id::text, u.handle, c.body as text from comments c join users u on u.id = c.user_id where c.id = ${uuid} and u.id <> ${viewer} and ${seenBy(viewer)}`);
    const target = found.rows[0];
    if (!target) throw new ApiError(404, 'target', 'Этого уже нет');
    if ((await db.$count(reports, and(eq(reports.reporterId, viewer), gt(reports.createdAt, today())))) >= DAY.reports) throw new ApiError(429, 'too-many', 'На сегодня жалоб хватит, продолжи завтра');
    const same = and(eq(reports.targetType, b.type), eq(reports.targetId, target.id), eq(reports.status, 'open'));
    if (await db.$count(reports, and(same, eq(reports.reporterId, viewer)))) return reply.status(201).send({ ok: true });
    const [r] = await db.insert(reports).values({ reporterId: viewer, targetType: b.type, targetId: target.id, reason: b.reason }).returning();
    const times = await db.$count(reports, same);
    if (times >= HIDE_AT && b.type === 'review') await db.update(reviews).set({ removedAt: new Date() }).where(eq(reviews.id, target.id));
    if (times >= HIDE_AT && b.type === 'comment') await db.update(comments).set({ removedAt: new Date() }).where(eq(comments.id, target.id));
    if (times >= HIDE_AT && b.type === 'list') await db.update(lists).set({ removedAt: new Date() }).where(eq(lists.id, target.id));
    await bot?.report(r!.id, { type: b.type, reason: b.reason, handle: target.handle, text: target.text ?? '', times, hidden: times >= HIDE_AT && b.type !== 'user' }).catch((e) => req.log.warn(cleanMessage(e)));
    return reply.status(201).send({ ok: true });
  });
}
