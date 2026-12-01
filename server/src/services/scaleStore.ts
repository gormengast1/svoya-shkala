import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { userScale } from '../db/schema.ts';
import { emptyCounts } from '../domain/scale.ts';

export type ScaleKind = 'film' | 'book';

// Шкала считается по последней оценке каждой работы: пересмотр заменяет старую оценку,
// «не досмотрел» и скрытые записи в шкалу не идут. Фильмы и сериалы — одна шкала, книги — другая.
export async function recomputeScale(db: Db, userId: string, kind: ScaleKind): Promise<number[]> {
  const kinds = kind === 'book' ? sql`('book')` : sql`('film','series')`;
  const rows = await db.execute<{ rating2: number; n: number }>(sql`
    select rating2, count(*)::int as n from (
      select distinct on (e.work_id) e.rating2
      from entries e join works w on w.id = e.work_id
      where e.user_id = ${userId} and e.rating2 is not null
        and e.unfinished_at_min is null and w.kind in ${kinds}
      order by e.work_id, e.watched_on desc nulls last, e.created_at desc
    ) last group by rating2`);
  const counts = emptyCounts();
  for (const r of rows.rows) counts[r.rating2 - 1] = r.n;
  await db
    .insert(userScale)
    .values({ userId, kind, counts })
    .onConflictDoUpdate({ target: [userScale.userId, userScale.kind], set: { counts, updatedAt: new Date() } });
  return counts;
}

export async function getScale(db: Db, userId: string, kind: ScaleKind): Promise<number[]> {
  const row = await db.query.userScale.findFirst({
    where: (s, { and, eq }) => and(eq(s.userId, userId), eq(s.kind, kind)),
  });
  return row?.counts ?? emptyCounts();
}

export const toRating2 = (r: number) => Math.round(r * 2);
export const fromRating2 = (r2: number | null) => (r2 == null ? null : r2 / 2);
