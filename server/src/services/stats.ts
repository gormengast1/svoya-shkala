import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { usedDays, userDays } from '../db/schema.ts';

// Сколько человек пользуются приложением. Считаем открытия по дням Ташкента,
// без сторонних счётчиков. Что именно люди смотрят, сюда не попадает.
const TODAY = sql`(now() at time zone 'Asia/Tashkent')::date`;

export async function markDay(db: Db, userId: string) {
  await db.insert(userDays).values({ userId, day: sql`${TODAY}` }).onConflictDoNothing();
}

// Чем выбирают фильм на вечер
export const USED = ['random', 'blind'] as const;
export async function markUsed(db: Db, userId: string, what: (typeof USED)[number]) {
  await db.insert(usedDays).values({ userId, what, day: sql`${TODAY}` }).onConflictDoNothing();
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
  quizToday: number;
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
      (select count(*) from quiz_picks where day = ${TODAY} and done)::int as "quizToday",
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
    `Прошли киноквиз сегодня: ${s.quizToday}`,
    '',
    s.faults ? `Разных сбоев за неделю: ${s.faults}, задели людей: ${s.faultPeople}. Подробно: /faults` : 'За неделю сбоев не было',
  ].join('\n');

// ── Возвращаются ли ──
// Неделя n: дни с 7n по 7n+6 после прихода. Считаем только тех, у кого она уже прошла целиком,
// иначе новички выглядели бы ушедшими.
const WEEKS = [1, 2, 4] as const;
const ENOUGH = 30; // людей меньше: процент скачет от одного человека, пишем только числа

export interface Group { name: string; people: number; one: number; two: number; weeks: { week: number; ripe: number; opened: number; wrote: number }[] }
export interface Returns { groups: Group[]; picked: { what: string; people: number; wrote: number }[]; pairs: { made: number; joined: number } }

export async function getReturns(db: Db): Promise<Returns> {
  const week = (n: number) => sql`
    count(*) filter (where p.d0 + ${7 * n + 6}::int < ${TODAY})::int as ${sql.raw(`ripe${n}`)},
    count(*) filter (where p.d0 + ${7 * n + 6}::int < ${TODAY} and exists (select 1 from user_days d where d.user_id = p.id and d.day between p.d0 + ${7 * n}::int and p.d0 + ${7 * n + 6}::int))::int as ${sql.raw(`opened${n}`)},
    count(*) filter (where p.d0 + ${7 * n + 6}::int < ${TODAY} and exists (select 1 from own o where o.user_id = p.id and o.day between p.d0 + ${7 * n}::int and p.d0 + ${7 * n + 6}::int))::int as ${sql.raw(`wrote${n}`)}`;
  const r = await db.execute<Record<string, number> & { grp: string }>(sql`
    with own as (select user_id, (created_at at time zone 'Asia/Tashkent')::date as day from entries where source <> 'import'),
    p as (
      select u.id, (u.created_at at time zone 'Asia/Tashkent')::date as d0, (select count(*) from own o where o.user_id = u.id) as n,
             exists (select 1 from imports i where i.user_id = u.id and i.status = 'done') as moved
      from users u where u.deleted_at is null
    ),
    g as (
      select p.*, 'Все' as grp, 0 as ord from p
      union all select p.*, case when moved then 'Перенесли Letterboxd' else 'Начали с нуля' end, 1 from p
      union all select p.*, 'Пришли на неделе с ' || to_char(date_trunc('week', d0), 'DD.MM'), 2 + (${TODAY} - date_trunc('week', d0)::date) / 7 from p where d0 > ${TODAY} - 56
    )
    select grp, count(*)::int as people, count(*) filter (where n >= 1)::int as one, count(*) filter (where n >= 2)::int as two,
      ${sql.join(WEEKS.map(week), sql`, `)}
    from g p group by grp, ord order by ord, grp`);
  const used = await db.execute<{ what: string; people: number; wrote: number }>(sql`
    select what, count(distinct d.user_id)::int as people,
      (count(distinct d.user_id) filter (where exists (select 1 from entries e where e.user_id = d.user_id and e.source <> 'import'
        and (e.created_at at time zone 'Asia/Tashkent')::date between d.day and d.day + 1)))::int as wrote
    from used_days d where d.day > ${TODAY} - 30 group by what order by what`);
  const pair = await db.execute<{ made: number; joined: number }>(sql`select count(*)::int as made, count(guest_id)::int as joined from pairs`);
  return {
    groups: r.rows.map((x) => ({ name: x.grp, people: x.people!, one: x.one!, two: x.two!, weeks: WEEKS.map((w) => ({ week: w, ripe: x[`ripe${w}`]!, opened: x[`opened${w}`]!, wrote: x[`wrote${w}`]! })) })),
    picked: used.rows,
    pairs: pair.rows[0]!,
  };
}

const of = (n: number, all: number) => `${n} из ${all}${all >= ENOUGH ? ` (${Math.round((n / all) * 100)}%)` : ''}`;
const PICKED: Record<string, string> = { random: 'Случайный фильм', blind: 'Вслепую' };

export const returnsText = (r: Returns) =>
  [
    ...r.groups.flatMap((g) => [
      `${g.name}: ${g.people}`,
      `Записали сами хоть раз: ${of(g.one, g.people)}, два раза и больше: ${of(g.two, g.people)}`,
      ...g.weeks.filter((w) => w.ripe).map((w) => `Через ${w.week} нед.: открывали ${of(w.opened, w.ripe)}, записывали ${of(w.wrote, w.ripe)}`),
      '',
    ]),
    ...(r.picked.length ? ['Выбор на вечер за месяц', ...r.picked.map((p) => `${PICKED[p.what] ?? p.what}: людей ${p.people}, записали фильм в тот же или следующий день: ${p.wrote}`)] : []),
    `Ссылок «вдвоём» за сутки: ${r.pairs.made}, по ним пришли: ${r.pairs.joined}`,
    ...(r.groups.some((g) => g.people >= ENOUGH) ? [] : ['', 'Людей пока мало, поэтому без процентов']),
  ].join('\n');
