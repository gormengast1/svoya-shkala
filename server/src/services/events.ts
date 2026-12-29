import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { ApiError, requireUser } from '../app.ts';
import type { Db } from '../db/client.ts';
import { users } from '../db/schema.ts';
import { shownTitle, type Lang } from './titles.ts';
import type { SQL } from 'drizzle-orm';

// Показы и клубы заводит только тот, кого автор пустил в организаторы
export async function requireOrganizer(db: Db, req: FastifyRequest, adminTgId?: number) {
  const id = requireUser(req);
  const u = await db.query.users.findFirst({ where: and(eq(users.id, id), isNull(users.deletedAt)) });
  if (u?.mutedAt) throw new ApiError(403, 'muted', 'Профиль закрыт из-за жалоб. Напиши автору приложения, если это ошибка');
  const admin = !!u && (u.role === 'admin' || u.tgId === adminTgId);
  if (!u || !(admin || u.role === 'organizer')) throw new ApiError(403, 'organizer', 'Показы и клубы создают организаторы. Отправь заявку');
  return { id, admin };
}

export interface EventLite extends Record<string, unknown> {
  id: string; title: string; place: string; startsAt: string; price: string | null; url: string | null; note: string | null; status: string;
  workId: string | null; film: string | null; year: number | null; poster: string | null; clubId: string | null; club: string | null;
  my: 'want' | 'going' | 'attended' | 'missed' | null; going: number; want: number; mine: boolean;
}
// Показ виден всем, пока организатора не закрыли и между людьми нет блокировки
export async function eventsWhere(db: Db, viewer: string, lang: Lang, where: SQL, order: SQL, limit: number): Promise<EventLite[]> {
  const r = await db.execute<EventLite>(sql`
    select v.id, v.title, v.place, v.starts_at as "startsAt", v.price, v.ticket_url as url, v.note, v.status, w.id as "workId", ${shownTitle(lang, 'w')} as film, w.year, w.poster_path as poster,
      c.id as "clubId", c.name as club, v.organizer_id = ${viewer} as mine, (select r.status from event_rsvps r where r.event_id = v.id and r.user_id = ${viewer}) as my,
      (select count(*)::int from event_rsvps r join users x on x.id = r.user_id where r.event_id = v.id and r.status in ('going', 'attended') and x.deleted_at is null) as going,
      (select count(*)::int from event_rsvps r join users x on x.id = r.user_id where r.event_id = v.id and r.status = 'want' and x.deleted_at is null) as want
    from events v join users u on u.id = v.organizer_id left join works w on w.id = v.work_id left join clubs c on c.id = v.club_id and c.deleted_at is null
    where u.deleted_at is null and u.muted_at is null
      and not exists (select 1 from blocks b where (b.blocker_id = ${viewer} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${viewer}))
      and ${where} order by ${order} limit ${limit}`);
  return r.rows;
}
