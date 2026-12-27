import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';

// Сбои: что сломалось, где, сколько раз и у скольких людей. Хранятся в своей базе,
// видит их только автор. Названия, рецензии, номера и токены сюда не попадают:
// из текста ошибки убираем всё, что мог ввести человек.

export type FaultSide = 'server' | 'job' | 'client' | 'crash' | 'source'; // crash: экран не открылся совсем, source: не ответила чужая база

export interface Fault {
  side: FaultSide;
  where: string; // маршрут, задача или экран
  error: unknown;
  stack?: string | null;
  version?: string | null;
  userId?: string | null;
}

export const VERSION = (process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7);
const NOTICES_PER_HOUR = 5;
const KINDS_PER_USER_DAY = 30;
const KEEP_DAYS = 90;

// Drizzle кладёт в текст ошибки весь запрос вместе со значениями, настоящая причина лежит глубже.
function reason(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  if (e.cause instanceof Error) return reason(e.cause);
  const code = (e as { code?: unknown }).code;
  return `${e.message.split(/\nparams:|Failed query:/)[0] || e.name}${typeof code === 'string' ? ` [${code}]` : ''}`;
}

export function cleanMessage(e: unknown): string {
  return reason(e)
    .replace(/https?:\/\/\S+/g, 'ссылка')
    .replace(/\S+@\S+/g, '…')
    .replace(/\b\d+:[\w-]{20,}|[\w-]{24,}(\.[\w-]+)*/g, '…')
    .replace(/(?<!\((?:reading|setting) )(["'`«“])[^"'`»”]*["'`»”]/g, '…')
    .replace(/\d{3,}/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

// Из стека берём только места в коде: первая строка повторяет текст ошибки.
export function cleanStack(stack: string | null | undefined): string | null {
  const at = [...(stack ?? '').matchAll(/([\w.-]+\.(?:[jt]sx?)):(\d+):(\d+)/g)].slice(0, 4).map((m) => `${m[1]}:${m[2]}:${m[3]}`);
  return at.length ? at.join(' < ') : null;
}

export function createFaults(db: Db, tell: (text: string) => Promise<void> = async () => {}) {
  async function save(f: Fault) {
    const message = cleanMessage(f.error) || 'без текста';
    const where = f.where.slice(0, 80);
    const id = createHash('sha256').update(`${f.side}|${where}|${message}`).digest('hex').slice(0, 12);
    const stack = cleanStack(f.stack ?? (f.error instanceof Error ? f.error.stack : null));
    const version = f.version ?? VERSION;

    if (f.userId) {
      const seen = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from fault_people where user_id = ${f.userId} and first_at > now() - interval '1 day' and fault_id <> ${id}`);
      if (seen.rows[0]!.n >= KINDS_PER_USER_DAY) return;
    }
    await db.execute(sql`
      insert into faults (id, side, place, message, stack, version) values (${id}, ${f.side}, ${where}, ${message}, ${stack}, ${version})
      on conflict (id) do update set times = faults.times + 1, last_at = now(), stack = excluded.stack, version = excluded.version`);
    if (f.userId) await db.execute(sql`insert into fault_people (fault_id, user_id) values (${id}, ${f.userId}) on conflict do nothing`);

    if (f.side === 'client' || f.side === 'source') return; // мелкое видно по команде, о серьёзном пишем сразу и один раз
    const mine = await db.execute(sql`
      update faults set told_at = now()
      where id = ${id} and told_at is null
        and (select count(*) from faults where told_at > now() - interval '1 hour') < ${NOTICES_PER_HOUR}
      returning id`);
    if (mine.rows.length) await tell(`Новый сбой\n${line({ side: f.side, place: where, message, version })}\n\nВсе сбои: /faults`);
  }

  // Учёт сбоев сам ничего не ломает и ответ надолго не держит.
  return async function report(f: Fault): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((r) => (timer = setTimeout(r, 3000)));
    await Promise.race([save(f).catch((e) => console.error('[faults]', cleanMessage(e))), late]);
    clearTimeout(timer);
  };
}

export type ReportFault = ReturnType<typeof createFaults>;

const SIDE: Record<FaultSide, string> = { server: 'Сервер', job: 'Фоновая задача', client: 'Приложение', crash: 'Экран не открылся', source: 'Чужая база' };
const line = (f: { side: FaultSide; place: string; message: string; version: string }) => `${SIDE[f.side]}, ${f.place}, версия ${f.version}\n${f.message}`;

interface FaultRow extends Record<string, unknown> {
  side: FaultSide;
  place: string;
  message: string;
  version: string;
  stack: string | null;
  times: number;
  people: number;
  last: string;
}

export async function faultsText(db: Db): Promise<string> {
  const r = await db.execute<FaultRow>(sql`
    select side, place, message, version, stack, times,
      (select count(*) from fault_people p where p.fault_id = f.id)::int as people,
      to_char(last_at at time zone 'Asia/Tashkent', 'DD.MM HH24:MI') as last
    from faults f where last_at > now() - interval '7 days'
    order by side = 'crash' desc, people desc, times desc limit 10`);
  if (!r.rows.length) return 'За неделю сбоев не было';
  return ['Сбои за неделю', ...r.rows.map((f) => `${line(f)}\nСколько раз: ${f.times}, людей: ${f.people}, последний: ${f.last}${f.stack ? `\n${f.stack}` : ''}`)].join('\n\n').slice(0, 4000);
}

export async function dropOldFaults(db: Db) {
  await db.execute(sql`delete from faults where last_at < now() - make_interval(days => ${KEEP_DAYS})`);
}
