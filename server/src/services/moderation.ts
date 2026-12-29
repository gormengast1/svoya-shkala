import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { langOf, type Lang } from './titles.ts';
import { auditLog, comments, datingProfiles, lists, organizerRequests, reports, reviews, users } from '../db/schema.ts';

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
  if (r.targetType === 'dating' && what !== 'keep') {
    await db.update(datingProfiles).set({ approved: false, reviewedAt: new Date() }).where(eq(datingProfiles.userId, r.targetId));
    if (what === 'mute') await db.update(users).set({ mutedAt: new Date() }).where(eq(users.id, r.targetId));
  }
  if (what === 'mute' && r.targetType !== 'dating') {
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
  return text || r.targetType === 'dating' ? 'Убрали. Видит только тот, кто написал' : 'Этого уже нет';
}

// Организатор и анкета: автор пускает или отказывает. asked — какую именно заявку он читал:
// человек мог успеть поменять текст, и старая кнопка пустила бы непрочитанное
export const stamp = (at: Date) => at.getTime().toString(36);
export async function decideEntry(db: Db, kind: 'org' | 'date', userId: string, asked: string, yes: boolean, actorTgId: number): Promise<{ said: string; tell: { tgId: number; lang: Lang } | null }> {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.deletedAt) return { said: 'Человек удалил аккаунт', tell: null };
  const now = kind === 'org' ? (await db.query.organizerRequests.findFirst({ where: eq(organizerRequests.userId, userId) }))?.at : (await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, userId) }))?.askedAt;
  if (!now) return { said: 'Заявки уже нет', tell: null };
  if (stamp(now) !== asked) return { said: 'Это старая заявка. Смотри последнюю', tell: null };
  const [done] = kind === 'org'
    ? await db.update(organizerRequests).set({ status: yes ? 'approved' : 'rejected' }).where(eq(organizerRequests.userId, userId)).returning({ id: organizerRequests.userId })
    : await db.update(datingProfiles).set({ approved: yes, reviewedAt: new Date() }).where(eq(datingProfiles.userId, userId)).returning({ id: datingProfiles.userId });
  if (!done) return { said: 'Заявки уже нет', tell: null };
  if (kind === 'org' && u.role !== 'admin') await db.update(users).set({ role: yes ? 'organizer' : 'user' }).where(eq(users.id, userId));
  await db.insert(auditLog).values({ actorTgId, action: `${kind}.${yes ? 'approve' : 'reject'}`, details: { userId } });
  return { said: yes ? 'Пустили' : 'Отказали', tell: { tgId: u.tgId, lang: langOf(u.lang) } };
}
