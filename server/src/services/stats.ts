import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { userDays } from '../db/schema.ts';

// Сколько человек пользуются приложением. Считаем открытия по дням Ташкента,
// без сторонних счётчиков. Что именно люди смотрят, сюда не попадает.
const TODAY = sql`(now() at time zone 'Asia/Tashkent')::date`;

export async function markDay(db: Db, userId: string) {
  await db.insert(userDays).values({ userId, day: sql`${TODAY}` }).onConflictDoNothing();
}

export interface Stats {
  people: number;
  newToday: number;
  newWeek: number;
  day: number;
  week: number;
  month: number;
  entries: number;
  entriesWeek: number;
  imported: number;
  faults: number;
  faultPeople: number;
  days: { day: string; n: number }[];
}

export async function getStats(db: Db): Promise<Stats> {
  const r = await db.execute<Omit<Stats, 'days'>>(sql`
    select
      (select count(*) from users where deleted_at is null)::int as people,
      (select count(*) from users where deleted_at is null and (created_at at time zone 'Asia/Tashkent')::date = ${TODAY})::int as "newToday",
      (select count(*) from users where deleted_at is null and (created_at at time zone 'Asia/Tashkent')::date > ${TODAY} - 7)::int as "newWeek",
      (select count(distinct user_id) from user_days where day = ${TODAY})::int as day,
      (select count(distinct user_id) from user_days where day > ${TODAY} - 7)::int as week,
      (select count(distinct user_id) from user_days where day > ${TODAY} - 30)::int as month,
      (select count(*) from entries where source <> 'import')::int as entries,
      (select count(*) from entries where source <> 'import' and created_at > now() - interval '7 days')::int as "entriesWeek",
      (select count(distinct user_id) from imports where status = 'done')::int as imported,
      (select count(*) from faults where last_at > now() - interval '7 days')::int as faults,
      (select count(distinct p.user_id) from fault_people p join faults f on f.id = p.fault_id where f.last_at > now() - interval '7 days')::int as "faultPeople"`);
  const days = await db.execute<{ day: string; n: number }>(sql`
    select to_char(d, 'DD.MM') as day, (select count(*) from user_days u where u.day = d::date)::int as n
    from generate_series(${TODAY} - 6, ${TODAY}, interval '1 day') d order by d`);
  return { ...r.rows[0]!, days: days.rows };
}

export const statsText = (s: Stats) =>
  [
    `Всего людей: ${s.people}`,
    `Новых: сегодня ${s.newToday}, за неделю ${s.newWeek}`,
    '',
    `Открывали приложение: сегодня ${s.day}, за неделю ${s.week}, за месяц ${s.month}`,
    s.days.map((d) => `${d.day}: ${d.n}`).join('\n'),
    '',
    `Записали сами: ${s.entries}, за неделю ${s.entriesWeek}`,
    `Перенесли Letterboxd: ${s.imported}`,
    '',
    s.faults ? `Разных сбоев за неделю: ${s.faults}, задели людей: ${s.faultPeople}. Подробно: /faults` : 'За неделю сбоев не было',
  ].join('\n');
