import type { IncomingMessage, ServerResponse } from 'node:http';
import { waitUntil } from '@vercel/functions';
import { loadConfig } from './config.ts';
import { createKinokubrik } from './create.ts';

// Тот же сервер одной функцией Vercel. Постоянного процесса нет, поэтому фоновые задачи
// разбираем после ответа, пока функция жива (до 300 с). Недоделанное продолжит следующий
// запрос: экран переноса сам спрашивает, как дела, а раз в сутки приходит крон.
const BUDGET = 270_000;
const EVERY = 5_000;

type App = Awaited<ReturnType<typeof createKinokubrik>>;
let started: Promise<App> | null = null;
let kickedAt = 0;

async function start(): Promise<App> {
  const k = await createKinokubrik(loadConfig({ ...process.env, NODE_ENV: 'production' }));
  await k.app.ready();
  return k;
}

function kick(k: App) {
  if (Date.now() - kickedAt < EVERY) return;
  kickedAt = Date.now();
  waitUntil(k.jobs.run(BUDGET).catch((e) => console.error('[jobs]', e)));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  let k: App;
  try {
    k = await (started ??= start());
  } catch (e) {
    started = null; // после исправления настроек не ждать нового запуска
    console.error(e);
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'setup', message: 'Сервер ещё настраивается. Загляни чуть позже' }));
    return;
  }
  // задача ставится до ответа, поэтому к этому моменту она уже в очереди
  const finished = new Promise<void>((r) => res.once('close', r));
  k.app.server.emit('request', req, res);
  await finished;
  kick(k);
}
