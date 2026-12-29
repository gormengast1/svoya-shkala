import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { trash } from '../db/schema.ts';
import { recomputeScale } from './scaleStore.ts';

// Недавно удалённое. Строку кладём целиком (to_jsonb) и так же возвращаем: номер, даты и отметки прежние.
// Чужое с неё не вернуть: лайки и ответы к удалённой рецензии уходят вместе с ней.
export const TRASH_DAYS = 30;
export type TrashKind = 'entry' | 'review' | 'note' | 'book' | 'comment';
type Tx = Pick<Db, 'insert' | 'execute'>;

export async function toss(db: Tx, userId: string, kind: TrashKind, workId: string, data: object): Promise<string> {
  const [t] = await db.insert(trash).values({ userId, kind, workId, data }).returning({ id: trash.id });
  return t!.id;
}

// true — вернули, false — возвращать некуда (рецензия, к которой был ответ, удалена), busy — книгу уже читают заново.
// Не вернули — строка остаётся в «Удалённом»
export async function untoss(db: Db, userId: string, id: string): Promise<boolean | 'busy' | null> {
  const back = await db.transaction(async (tx) => {
    const [t] = (await tx.execute<{ kind: TrashKind; work: string; type: string }>(sql`
      select t.kind, t.work_id as work, w.kind as type from trash t join works w on w.id = t.work_id where t.id = ${id} and t.user_id = ${userId} for update of t`)).rows;
    if (!t) return null;
    const part = (name: string) => sql`(select nullif(data -> ${name}::text, 'null'::jsonb) from trash where id = ${id})`;
    // без «on conflict» не обойтись: пока лежало, человек мог завести такое же снова
    if (t.kind === 'entry') {
      const r = await tx.execute(sql`insert into entries select * from jsonb_populate_record(null::entries, ${part('entry')}) on conflict do nothing returning id`);
      if (!r.rows.length) return false;
      await tx.execute(sql`insert into reviews select r.* from jsonb_populate_record(null::reviews, ${part('review')}) r join entries e on e.id = r.entry_id on conflict do nothing`);
      await tx.execute(sql`update user_works set status = 'done' where user_id = ${userId} and work_id = ${t.work} and (${part('done')})::boolean`);
    } else if (t.kind === 'review') {
      const r = await tx.execute(sql`insert into reviews select r.* from jsonb_populate_record(null::reviews, ${part('review')}) r join entries e on e.id = r.entry_id on conflict do nothing returning id`);
      if (!r.rows.length) return false;
    } else if (t.kind === 'note') {
      await tx.execute(sql`insert into book_notes select * from jsonb_populate_record(null::book_notes, ${part('note')}) on conflict do nothing`);
    } else if (t.kind === 'book') {
      // Снова поставил на полку, но читать не начал: терять там нечего, прежнее чтение встаёт на место.
      // Начал заново: не трогаем ни то ни другое, удалённое остаётся лежать
      const [now] = (await tx.execute<{ poster: string | null }>(sql`
        delete from user_works u where u.user_id = ${userId} and u.work_id = ${t.work} and u.status in ('want', 'in_progress') and coalesce(u.progress, 0) = 0 and u.felt is null
          and not exists (select 1 from progress_events p where p.user_id = u.user_id and p.work_id = u.work_id) returning u.custom_poster as poster`)).rows;
      const r = await tx.execute(sql`insert into user_works select * from jsonb_populate_record(null::user_works, ${part('book')}) on conflict do nothing returning work_id`);
      if (!r.rows.length) return 'busy';
      if (now?.poster) await tx.execute(sql`update user_works set custom_poster = ${now.poster} where user_id = ${userId} and work_id = ${t.work}`); // фото обложки сняли уже после
      await tx.execute(sql`insert into progress_events select * from jsonb_populate_recordset(null::progress_events, ${part('pages')}) on conflict do nothing`);
    } else {
      const r = await tx.execute(sql`insert into comments select c.* from jsonb_populate_record(null::comments, ${part('comment')}) c join reviews r on r.id = c.review_id join users u on u.id = c.user_id on conflict do nothing returning id`);
      if (!r.rows.length) return false;
    }
    await tx.execute(sql`delete from trash where id = ${id}`);
    return t;
  });
  if (!back || back === 'busy') return back;
  if (back.kind === 'entry') await recomputeScale(db, userId, back.type === 'book' ? 'book' : 'film');
  return true;
}

export async function dropOldTrash(db: Db) {
  await db.execute(sql`delete from trash where created_at < now() - make_interval(days => ${TRASH_DAYS})`);
  await db.execute(sql`delete from lists where deleted_at < now() - make_interval(days => ${TRASH_DAYS})`);
}
