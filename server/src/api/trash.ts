import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { shownTitle } from '../services/titles.ts';
import { TRASH_DAYS, untoss } from '../services/trash.ts';

const PAGE = 50;

// Недавно удалённое: видит и возвращает только тот, кто удалил. Списки лежат в своей таблице, здесь они рядом
export async function trashRoutes(app: FastifyInstance, { db }: Deps) {
  app.get('/me/trash', async (req) => {
    const userId = requireUser(req);
    const { offset } = z.object({ offset: z.coerce.number().int().min(0).max(100_000).default(0) }).parse(req.query);
    const r = await db.execute(sql`
      select * from (
        select t.id, t.kind, ${shownTitle(req.lang, 'w')} as title, w.kind as "workKind", left(coalesce(t.data -> 'review' ->> 'body', t.data -> 'note' ->> 'body', t.data -> 'comment' ->> 'body'), 200) as text,
          t.data -> 'entry' ->> 'watched_on' as "on", t.created_at as at
        from trash t join works w on w.id = t.work_id where t.user_id = ${userId} and t.created_at > now() - make_interval(days => ${TRASH_DAYS})
        union all
        select l.id, case when l.shelf then 'shelf' else 'list' end, l.title, null, null, null, l.deleted_at
        from lists l where l.owner_id = ${userId} and l.kind = 'own' and l.deleted_at > now() - make_interval(days => ${TRASH_DAYS})
      ) x order by at desc, id limit ${PAGE + 1} offset ${offset}`);
    return { items: r.rows.slice(0, PAGE), next: r.rows.length > PAGE ? offset + PAGE : null };
  });

  app.post('/me/trash/:id/restore', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const done = await untoss(db, userId, id);
    if (done === null) throw new ApiError(404, 'trash', 'Этого уже нет в удалённом');
    if (done === 'busy') throw new ApiError(409, 'trash-busy', 'Эта книга снова на полке, и в ней уже есть отметки. Чтобы вернуть прежние, сначала убери её');
    if (!done) throw new ApiError(409, 'trash-lost', 'Вернуть некуда: запись, к которой это относилось, удалена или уже с новой рецензией');
    return { ok: true };
  });

  // Стереть всё сразу и насовсем
  app.delete('/me/trash', async (req) => {
    const userId = requireUser(req);
    await db.execute(sql`delete from trash where user_id = ${userId}`);
    await db.execute(sql`delete from lists where owner_id = ${userId} and kind = 'own' and deleted_at is not null`);
    return { ok: true };
  });
}
