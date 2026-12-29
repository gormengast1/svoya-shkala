import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import type { Db } from '../db/client.ts';
import { listItems, lists, works } from '../db/schema.ts';
import { LIST_FILMS, LIST_NOTE, LIST_TITLE, LISTS } from '../domain/lists.ts';
import { photo, seenBy } from '../services/people.ts';
import { fromRating2 } from '../services/scaleStore.ts';
import { shownTitle, type Lang } from '../services/titles.ts';
import { visibleTo } from './books.ts';

export type ListLite = { id: string; title: string; ranked: boolean; hidden: boolean; shelf: boolean; count: number; posters: (string | null)[]; has?: boolean; handle: string | null; name: string };

// l — список, u — его хозяин. Чужой список виден, если открыт и сам список, и профиль
export const listSeenBy = (viewer: string): SQL => sql`(l.kind = 'own' and l.deleted_at is null and (l.owner_id = ${viewer} or (not l.hidden and l.removed_at is null and ${seenBy(viewer)})))`;
// книги, которые хозяин добавил сам, другим не видны и в счёт не идут
const itemSeenBy = (viewer: string): SQL => sql`(w.added_by is null or w.added_by = ${viewer})`;

// своё фото обложки видит только тот, кто его поставил
const coverFor = (viewer: string): SQL => sql`coalesce((select u2.custom_poster from user_works u2 where u2.user_id = ${viewer} and u2.work_id = w.id), w.poster_path)`;

export async function listsWhere(db: Db, viewer: string, where: SQL, limit: number, workId: string | null = null): Promise<ListLite[]> {
  const r = await db.execute<ListLite & Record<string, unknown>>(sql`
    select l.id, l.title, l.ranked, l.hidden, l.shelf, u.handle, u.name,
      (select count(*)::int from list_items i join works w on w.id = i.work_id where i.list_id = l.id and ${itemSeenBy(viewer)}) as count,
      array(select ${coverFor(viewer)} from list_items i join works w on w.id = i.work_id where i.list_id = l.id and ${itemSeenBy(viewer)} order by i.position, w.id limit 4) as posters
      ${workId ? sql`, exists (select 1 from list_items i where i.list_id = l.id and i.work_id = ${workId}) as has` : sql``}
    from lists l join users u on u.id = l.owner_id
    where ${listSeenBy(viewer)} and ${where} order by l.updated_at desc, l.id limit ${limit}`);
  return r.rows;
}

export async function listRoutes(app: FastifyInstance, { db, bot }: Deps) {
  const idOf = (req: FastifyRequest) => z.object({ id: z.string().uuid() }).parse(req.params).id;
  const itemOf = (req: FastifyRequest) => z.object({ id: z.string().uuid(), workId: z.string().uuid() }).parse(req.params);
  const fields = {
    title: z.string().trim().min(1).max(LIST_TITLE),
    note: z.string().trim().max(LIST_NOTE).transform((s) => s || null),
    ranked: z.boolean(),
    hidden: z.boolean(),
  };
  const missing = () => new ApiError(404, 'list', 'Такого списка нет, или он закрыт');

  async function own(req: FastifyRequest, id: string) {
    const l = await db.query.lists.findFirst({ where: and(eq(lists.id, id), eq(lists.ownerId, requireUser(req)), eq(lists.kind, 'own'), sql`${lists.deletedAt} is null`) });
    if (!l) throw missing();
    return l;
  }
  const touch = (id: string) => db.update(lists).set({ updatedAt: new Date() }).where(eq(lists.id, id));

  app.get('/me/lists', async (req) => {
    const userId = requireUser(req);
    const { work } = z.object({ work: z.string().uuid().optional() }).parse(req.query);
    return { items: await listsWhere(db, userId, sql`l.owner_id = ${userId}`, LISTS, work ?? null) };
  });

  app.post('/me/lists', async (req, reply) => {
    const ownerId = requireUser(req);
    const { workId, ...b } = z.object({ title: fields.title, note: fields.note.optional(), ranked: fields.ranked.default(false), hidden: fields.hidden.default(false), shelf: z.boolean().default(false), workId: z.string().uuid().optional() }).parse(req.body);
    // удалённых храним не больше, чем бывает живых: иначе создавай и удаляй без конца
    await db.execute(sql`delete from lists where id in (select id from lists where owner_id = ${ownerId} and kind = 'own' and deleted_at is not null order by deleted_at desc offset ${LISTS})`);
    if ((await db.$count(lists, and(eq(lists.ownerId, ownerId), eq(lists.kind, 'own'), sql`${lists.deletedAt} is null`))) >= LISTS) throw new ApiError(400, 'lists-full', 'Больше 200 списков пока нельзя');
    if (workId) await workFor(ownerId, workId);
    const id = await db.transaction(async (tx) => {
      const [l] = await tx.insert(lists).values({ ...b, ownerId }).returning({ id: lists.id });
      if (workId) await tx.insert(listItems).values({ listId: l!.id, workId, position: 0 });
      return l!.id;
    });
    return reply.status(201).send({ id });
  });

  async function workFor(userId: string, id: string) {
    if (!(await db.$count(works, and(eq(works.id, id), visibleTo(userId))))) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
  }

  app.get('/lists/:id', async (req) => {
    const viewer = requireUser(req);
    const id = idOf(req);
    const [l] = (await db.execute<{ id: string; title: string; note: string | null; ranked: boolean; hidden: boolean; shelf: boolean; removed: boolean; mine: boolean; handle: string | null; name: string; photo: string | null }>(sql`
      select l.id, l.title, l.note, l.ranked, l.hidden, l.shelf, l.removed_at is not null as removed, l.owner_id = ${viewer} as mine, u.handle, u.name, ${photo} as photo
      from lists l join users u on u.id = l.owner_id where l.id = ${id} and ${listSeenBy(viewer)}`)).rows;
    if (!l) throw missing();
    const { handle, name, photo: face, ...rest } = l;
    return { ...rest, who: { handle: handle ?? '', name, photo: face }, items: await itemsOf(id, viewer, req.lang) };
  });

  // Оценка и «смотрел» — того, кто смотрит, а не хозяина
  async function itemsOf(id: string, viewer: string, lang: Lang) {
    const r = await db.execute<{ id: string; kind: string; title: string; year: number | null; poster: string | null; directors: string[] | null; note: string | null; seen: boolean; rating2: number | null }>(sql`
      select w.id, w.kind, ${shownTitle(lang, 'w')} as title, w.year, ${coverFor(viewer)} as poster, w.directors, i.note, m.seen is true as seen, m.rating2
      from list_items i join works w on w.id = i.work_id
      left join lateral (select bool_or(e.unfinished_at_min is null) as seen,
          (array_agg(e.rating2 order by e.watched_on desc nulls last, e.created_at desc) filter (where e.rating2 is not null and e.unfinished_at_min is null))[1] as rating2
        from entries e where e.user_id = ${viewer} and e.work_id = w.id) m on true
      where i.list_id = ${id} and ${itemSeenBy(viewer)} order by i.position, w.id`);
    return r.rows.map(({ rating2, ...w }) => ({ ...w, rating: fromRating2(rating2) }));
  }

  app.patch('/lists/:id', async (req) => {
    const b = z.object({ title: fields.title.optional(), note: fields.note.optional(), ranked: fields.ranked.optional(), hidden: fields.hidden.optional() }).parse(req.body);
    const l = await own(req, idOf(req));
    await db.update(lists).set({ ...b, updatedAt: new Date() }).where(eq(lists.id, l.id));
    return { ok: true };
  });

  app.delete('/lists/:id', async (req) => {
    const l = await own(req, idOf(req));
    await db.update(lists).set({ deletedAt: new Date() }).where(eq(lists.id, l.id));
    return { ok: true };
  });
  app.post('/lists/:id/restore', async (req) => {
    const r = await db.update(lists).set({ deletedAt: null }).where(and(eq(lists.id, idOf(req)), eq(lists.ownerId, requireUser(req)), eq(lists.kind, 'own'))).returning({ id: lists.id });
    if (!r.length) throw missing();
    return { ok: true };
  });

  app.put('/lists/:id/items/:workId', async (req) => {
    const { id, workId } = itemOf(req);
    const l = await own(req, id);
    await workFor(l.ownerId!, workId);
    if ((await db.$count(listItems, eq(listItems.listId, id))) >= LIST_FILMS) throw new ApiError(400, 'list-full', 'В списке уже 500, больше не поместится');
    await db.execute(sql`insert into list_items (list_id, work_id, position) select ${id}, ${workId}, coalesce(max(i.position) + 1, 0) from list_items i where i.list_id = ${id} on conflict do nothing`);
    await touch(id);
    return { ok: true };
  });
  app.delete('/lists/:id/items/:workId', async (req) => {
    const { id, workId } = itemOf(req);
    await own(req, id);
    await db.delete(listItems).where(and(eq(listItems.listId, id), eq(listItems.workId, workId)));
    await touch(id);
    return { ok: true };
  });

  // Порядок и что убрали: на вход, что осталось и как стоит. Добавленное с другого устройства не трогаем,
  // оно уходит в конец; новое сюда не попадает
  app.put('/lists/:id/order', async (req) => {
    const { ids, removed } = z.object({ ids: z.array(z.string().uuid()).max(LIST_FILMS), removed: z.array(z.string().uuid()).max(LIST_FILMS).default([]) }).parse(req.body);
    const l = await own(req, idOf(req));
    await db.transaction(async (tx) => {
      if (removed.length) await tx.delete(listItems).where(and(eq(listItems.listId, l.id), inArray(listItems.workId, removed)));
      await tx.update(listItems).set({ position: sql`${listItems.position} + ${LIST_FILMS}` }).where(eq(listItems.listId, l.id));
      if (ids.length) {
        await tx.execute(sql`update list_items i set position = o.at from (values ${sql.join(ids.map((x, at) => sql`(${x}::uuid, ${at}::int)`), sql`, `)}) as o(id, at) where i.list_id = ${l.id} and i.work_id = o.id`);
      }
      await tx.execute(sql`update list_items i set position = o.at from (select work_id, row_number() over (order by position, work_id) - 1 as at from list_items where list_id = ${l.id}) o where i.list_id = ${l.id} and i.work_id = o.work_id`);
    });
    await touch(l.id);
    return { ok: true };
  });

  // Ссылка работает, только если список и правда виден другим
  app.get('/lists/:id/link', async (req) => {
    const viewer = requireUser(req);
    const id = idOf(req);
    const r = await db.execute<{ shown: boolean }>(sql`select (not l.hidden and l.removed_at is null and u.opened_at is not null and u.muted_at is null) as shown from lists l join users u on u.id = l.owner_id where l.id = ${id} and ${listSeenBy(viewer)}`);
    if (!r.rows[0]) throw missing();
    if (!r.rows[0].shown) throw new ApiError(403, 'not-open', 'Чтобы поделиться списком, открой профиль и сними «Только я»');
    const link = await bot?.link(`l_${id}`);
    if (!link) throw new ApiError(503, 'bot', 'Ссылка не получилась. Попробуй ещё раз');
    return { link };
  });
}
