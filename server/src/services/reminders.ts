import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { nudges } from '../db/schema.ts';
import { notTaken, type MainBot } from '../bot/bots.ts';
import { BOT_TEXTS as T } from '../bot/texts.ts';
import { BETWEEN_DAYS, digestMonth, FORGOTTEN_DAYS, politeHour, STALE_DAYS } from '../domain/reminders.ts';
import { cleanMessage } from './faults.ts';
import { langOf, shownTitle } from './titles.ts';

// Кому можно писать: не удалился и не выключил в настройках
const wanted = sql`u.deleted_at is null and coalesce((u.notification_groups->>'works')::boolean, true)`;

interface Digest extends Record<string, unknown> { id: string; tg: string; lang: string; films: number; books: number; pages: number }
interface Stale extends Record<string, unknown> { id: string; tg: string; lang: string; work: string; ru: string; uz: string; en: string; page: number; day: string }

// Раз в день. Отметка о сообщении ставится до отправки: лучше пропустить одно, чем прислать дважды.
// Telegram точно не взял — отметку снимаем и в конце падаем: очередь повторит, а сбой виден в /faults
export async function remind(db: Db, bot: Pick<MainBot, 'remind'>, now = Date.now()): Promise<number> {
  if (!politeHour(now)) return 0;
  let sent = 0;
  let missed: unknown = null;
  let misses = 0;
  const say = async (user: { id: string; tg: string }, kind: 'digest' | 'book', key: string, go: () => Promise<void>) => {
    if (misses >= 5) return; // Telegram не отвечает: остальных не мучаем, до них дойдёт повтор
    const [mark] = await db.insert(nudges).values({ userId: user.id, kind, key, at: new Date(now) }).onConflictDoNothing().returning({ key: nudges.key });
    if (!mark) return;
    // один не дошёл: остальные не виноваты
    await go().then(() => sent++, async (e) => {
      console.warn('[reminders]', cleanMessage(e));
      if (!notTaken(e)) return;
      await db.delete(nudges).where(and(eq(nudges.userId, user.id), eq(nudges.kind, kind), eq(nudges.key, key)));
      missed = e;
      misses++;
    });
  };

  const month = digestMonth(now);
  if (month) {
    const [from, to] = [sql`${`${month}-01`}::date`, sql`(${`${month}-01`}::date + interval '1 month')::date`];
    // Страницы: отмеченные за месяц и то, что оставалось в книгах, которые дочитал
    const r = await db.execute<Digest>(sql`
      select u.id, u.tg_id as tg, u.lang, e.films, e.books, greatest(0, p.n + e.rest)::int as pages
      from users u,
        lateral (select (count(*) filter (where x.kind = 'film'))::int as films, (count(*) filter (where x.kind = 'book'))::int as books, coalesce(sum(x.rest) filter (where x.kind = 'book'), 0)::int as rest
          from (select distinct w.id, w.kind, greatest(0, coalesce(uw.pages, w.pages, 0) - coalesce(uw.progress, 0)) as rest
            from entries e join works w on w.id = e.work_id left join user_works uw on uw.user_id = e.user_id and uw.work_id = w.id
            where e.user_id = u.id and e.unfinished_at_min is null and w.kind in ('film', 'book') and e.watched_on >= ${from} and e.watched_on < ${to}) x) e,
        lateral (select coalesce(sum(g.amount), 0)::int as n from progress_events g
          where g.user_id = u.id and (g.at at time zone 'Asia/Tashkent')::date >= ${from} and (g.at at time zone 'Asia/Tashkent')::date < ${to}) p
      where ${wanted} and e.films + e.books + greatest(0, p.n) > 0
        and not exists (select 1 from nudges n where n.user_id = u.id and n.kind = 'digest' and n.key = ${month})`);
    const m = Number(month.slice(5)) - 1;
    const year = m === 11 ? Number(month.slice(0, 4)) : null; // в декабрьской сводке зовём в итоги года
    for (const u of r.rows) {
      const lang = langOf(u.lang);
      await say(u, 'digest', month, () => bot.remind(Number(u.tg), T.digest[lang](m, u, year), year ? `recap_${year}` : 'diary', lang));
    }
    if (missed) throw missed;
    return sent; // в один день два сообщения не шлём
  }

  const day = sql`${new Date(now).toISOString()}::timestamptz`;
  const r = await db.execute<Stale>(sql`
    select distinct on (u.id) u.id, u.tg_id as tg, u.lang, w.id as work, ${shownTitle('ru', 'w')} as ru, ${shownTitle('uz', 'w')} as uz, ${shownTitle('en', 'w')} as en,
      coalesce(x.progress, 0) as page, to_char(x.updated_at at time zone 'Asia/Tashkent', 'YYYY-MM-DD') as day
    from user_works x join users u on u.id = x.user_id join works w on w.id = x.work_id and w.kind = 'book'
    where ${wanted} and x.status = 'in_progress'
      and x.updated_at < ${day} - make_interval(days => ${STALE_DAYS}) and x.updated_at > ${day} - make_interval(days => ${FORGOTTEN_DAYS})
      and not exists (select 1 from nudges n where n.user_id = u.id and n.kind = 'book'
        and (n.at > ${day} - make_interval(days => ${BETWEEN_DAYS}) or n.key = w.id || ':' || to_char(x.updated_at at time zone 'Asia/Tashkent', 'YYYY-MM-DD')))
    order by u.id, x.updated_at desc`);
  for (const b of r.rows) {
    const lang = langOf(b.lang);
    await say(b, 'book', `${b.work}:${b.day}`, () => bot.remind(Number(b.tg), T.staleBook[lang](b[lang], b.page), `book_${b.work}`, lang));
  }
  if (missed) throw missed;
  return sent;
}
