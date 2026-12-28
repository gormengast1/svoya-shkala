import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { auditLog, comments, lists, reports, reviews, users } from '../db/schema.ts';

// Автор решил по жалобе. Решение закрывает все жалобы на то же самое.
export async function decideReport(db: Db, reportId: string, what: 'remove' | 'keep' | 'mute', actorTgId: number): Promise<string> {
  const r = await db.query.reports.findFirst({ where: eq(reports.id, reportId) });
  if (!r) return 'Жалобы уже нет';
  const removedAt = what === 'keep' ? null : new Date();
  const [text] = r.targetType === 'review'
    ? await db.update(reviews).set({ removedAt }).where(eq(reviews.id, r.targetId)).returning({ id: reviews.id })
    : r.targetType === 'comment'
      ? await db.update(comments).set({ removedAt }).where(eq(comments.id, r.targetId)).returning({ id: comments.id })
      : r.targetType === 'list'
      ? await db.update(lists).set({ removedAt }).where(eq(lists.id, r.targetId)).returning({ id: lists.id })
      : [];
  if (what === 'mute') {
    const author = r.targetType === 'user' ? sql`${r.targetId}::uuid`
      : r.targetType === 'review' ? sql`(select e.user_id from reviews r join entries e on e.id = r.entry_id where r.id = ${r.targetId}::uuid)`
      : r.targetType === 'list' ? sql`(select l.owner_id from lists l where l.id = ${r.targetId}::uuid)`
      : sql`(select c.user_id from comments c where c.id = ${r.targetId}::uuid)`;
    await db.update(users).set({ mutedAt: new Date() }).where(sql`${users.id} = ${author}`);
  } else if (r.targetType === 'user' && what === 'keep') {
    await db.update(users).set({ mutedAt: null }).where(eq(users.id, r.targetId));
  }
  await db.update(reports).set({ status: what === 'keep' ? 'closed' : 'acted' }).where(and(eq(reports.targetType, r.targetType), eq(reports.targetId, r.targetId)));
  await db.insert(auditLog).values({ actorTgId, action: `report.${what}`, details: { reportId } });
  if (what === 'mute') return 'Профиль закрыт для всех. Вернуть: «Оставить» под жалобой на профиль';
  if (what === 'keep') return 'Оставили';
  return text ? 'Убрали. Видит только тот, кто написал' : 'Этого уже нет';
}
