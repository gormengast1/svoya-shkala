import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { cleanMessage, cleanStack, type ReportFault } from '../services/faults.ts';

// Очередь фоновых задач в той же PostgreSQL, таблица job_queue. Без постоянного процесса:
// на Vercel задачи разбирает run() после ответа на любой запрос, на своём сервере тот же
// run() крутит start(). Разбирает всегда кто-то один (строка-замок), задачу после сбоя
// повторяем. Процесс оборвался или его заморозили: строка-замок истекает за LEASE_SEC,
// и следующий, кто её возьмёт, продолжит все брошенные задачи.

export const JOBS = [
  'import.run',
  'import.apply-row',
  'catalog.refresh',
  'catalog.translate',
  'catalog.year',
  'catalog.spines',
  'events.schedule-reminders',
  'events.remind',
  'events.after',
  'series.autopause',
  'series.refresh',
  'moderation.dating-profile',
  'moderation.report',
  'dating.mutual',
  'account.export',
  'account.purge',
  'faults.clean',
  'reminders.daily',
] as const;
export type JobName = (typeof JOBS)[number];

// until — до какого времени можно работать; длинная задача к этому сроку ставит продолжение и выходит
export type Handler = (data: Record<string, unknown>, ctx: { until: number }) => Promise<void>;

export interface Jobs {
  send(name: JobName, data: object, opts?: { startAfter?: number | Date; singletonKey?: string }): Promise<void>;
  work(name: JobName, handler: Handler): void;
  daily(name: JobName, hourUtc: number): void;
  run(budgetMs: number): Promise<number>; // сколько задач сделали
  start(): void;
  stop(): Promise<void>;
}

const SLOTS = 10; // задач одновременно
const SLICE = 240_000; // дольше одна задача подряд не работает
const LOCK_SEC = 330; // больше SLICE и больше срока жизни функции на Vercel (300 с)
const LEASE_SEC = 30;
const TRIES = 4;
const WAIT_FOR_NEXT = 60_000; // если следующая задача скоро, подождём её, а не выйдем

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Row extends Record<string, unknown> {
  id: string;
  name: JobName;
  data: Record<string, unknown>;
  attempts: number;
}

export function createJobs(db: Db, fault?: ReportFault): Jobs {
  const handlers = new Map<string, Handler>();
  const dailyAt = new Map<string, number>();
  let running: Promise<number> | null = null;
  let planned = false;
  let stopping = false;
  let loop: Promise<void> | null = null;

  const nextDay = (hour: number) => {
    const d = new Date();
    d.setUTCHours(hour, 0, 0, 0);
    if (d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + 1);
    return d;
  };

  async function send(name: JobName, data: object, opts: { startAfter?: number | Date; singletonKey?: string } = {}) {
    const at = opts.startAfter instanceof Date ? opts.startAfter : new Date(Date.now() + (opts.startAfter ?? 0) * 1000);
    await db.execute(sql`
      insert into job_queue (name, data, key, run_at)
      values (${name}, ${JSON.stringify(data)}::jsonb, ${opts.singletonKey ?? null}, ${at.toISOString()}::timestamptz)
      on conflict (name, key) do update set data = excluded.data, run_at = excluded.run_at, attempts = 0, failed_at = null, error = null
      where job_queue.failed_at is not null`); // сдавшаяся задача с тем же ключом не должна закрывать дорогу новой
  }

  // Замок на весь разбор: одновременно открытые приложения не запускают его по многу раз.
  async function lease(owner: string): Promise<boolean> {
    const r = await db.execute(sql`
      insert into job_queue (name, key, data, run_at, locked_until)
      values ('_lease', 'lease', ${JSON.stringify({ owner })}::jsonb, 'infinity', now() + make_interval(secs => ${LEASE_SEC}))
      on conflict (name, key) do update set data = excluded.data, locked_until = excluded.locked_until
      where job_queue.locked_until < now() or job_queue.data ->> 'owner' = ${owner}
      returning id`);
    return r.rows.length > 0;
  }

  async function claim(): Promise<Row | null> {
    const r = await db.execute<Row>(sql`
      update job_queue set locked_until = now() + make_interval(secs => ${LOCK_SEC}), attempts = attempts + 1
      where id = (
        select id from job_queue
        where run_at <= now() and (locked_until is null or locked_until < now()) and failed_at is null
        order by run_at limit 1 for update skip locked)
      returning id, name, data, attempts`);
    return r.rows[0] ?? null;
  }

  async function nextIn(): Promise<number> {
    const r = await db.execute<{ ms: number | null }>(sql`
      select extract(epoch from min(greatest(run_at, case when exists (
        select 1 from job_queue l where l.name = '_lease' and l.locked_until > now()) then locked_until end)) - now()) * 1000 as ms from job_queue
      where failed_at is null and run_at < 'infinity'`);
    return r.rows[0]?.ms == null ? Infinity : Math.max(0, Number(r.rows[0].ms));
  }

  async function perform(job: Row, deadline: number) {
    try {
      const h = handlers.get(job.name);
      if (!h) throw new Error(`Нет обработчика ${job.name}`);
      await h(job.data, { until: Math.min(deadline, Date.now() + SLICE) });
      const hour = dailyAt.get(job.name);
      if (hour == null) await db.execute(sql`delete from job_queue where id = ${job.id}`);
      else await db.execute(sql`update job_queue set run_at = ${nextDay(hour).toISOString()}::timestamptz, locked_until = null, attempts = 0 where id = ${job.id}`);
    } catch (e) {
      console.error('[jobs]', job.name, job.id, cleanMessage(e), cleanStack((e as Error)?.stack));
      const last = job.attempts >= TRIES && !dailyAt.has(job.name);
      await db.execute(sql`
        update job_queue set locked_until = null, error = ${cleanMessage(e)},
          run_at = now() + make_interval(secs => ${60 * 2 ** Math.min(job.attempts - 1, 6)}),
          failed_at = ${last ? sql`now()` : sql`null`}
        where id = ${job.id}`);
      // повторы часто чинят сами себя: о задаче сообщаем, когда она сдалась совсем
      if (last || dailyAt.has(job.name)) await fault?.({ side: 'job', where: job.name, error: e });
    }
  }

  // Разбор уже идёт: отдаём его же обещание. На Vercel им держится каждый запрос, и функция не замрёт, пока есть работа.
  const run = (budgetMs: number) => (running ??= work(budgetMs).finally(() => (running = null)));

  async function work(budgetMs: number): Promise<number> {
    const owner = crypto.randomUUID();
    let beat: ReturnType<typeof setInterval> | undefined;
    let beating: Promise<unknown> = Promise.resolve();
    let done = 0;
    let lost = false; // замок ушёл другому: пока нас держали замороженными, работу подхватили
    try {
      if (!planned) {
        for (const [name, hour] of dailyAt) await send(name as JobName, {}, { startAfter: nextDay(hour), singletonKey: 'daily' });
        planned = true;
      }
      if ((await nextIn()) > Math.min(WAIT_FOR_NEXT, budgetMs)) return 0;
      if (!(await lease(owner))) return 0;
      await db.execute(sql`update job_queue set locked_until = null where locked_until is not null and name <> '_lease'`);
      beat = setInterval(() => (beating = lease(owner).then((mine) => void (lost ||= !mine), () => {})), (LEASE_SEC * 1000) / 3);

      const deadline = Date.now() + budgetMs;
      let active = 0;
      await Promise.all(
        Array.from({ length: SLOTS }, async () => {
          while (!stopping && !lost && Date.now() < deadline) {
            const job = await claim();
            if (job) {
              active++;
              try {
                await perform(job, deadline);
                done++;
              } finally {
                active--;
              }
              continue;
            }
            // пусто: другие ещё работают и могут добавить задач, либо следующая вот-вот
            if (active === 0 && (await nextIn()) > Math.min(WAIT_FOR_NEXT, deadline - Date.now())) return;
            await wait(500);
          }
        }),
      );
      return done;
    } finally {
      clearInterval(beat);
      await beating;
      await db.execute(sql`delete from job_queue where name = '_lease' and data ->> 'owner' = ${owner}`).catch(() => {});
    }
  }

  return {
    send,
    work: (name, handler) => void handlers.set(name, handler),
    daily: (name, hourUtc) => void dailyAt.set(name, hourUtc),
    run,
    start() {
      loop ??= (async () => {
        while (!stopping) {
          await run(SLICE).catch((e) => console.error('[jobs]', e));
          if (!stopping) await wait(2000);
        }
      })();
    },
    async stop() {
      stopping = true;
      await loop;
    },
  };
}
