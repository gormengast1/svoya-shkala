import type { IncomingMessage, ServerResponse } from 'node:http';
import { waitUntil } from '@vercel/functions';
import { loadConfig } from './config.ts';
import { createKinokubrik } from './create.ts';
import { cleanMessage } from './services/faults.ts';

// Тот же сервер одной функцией Vercel. Постоянного процесса нет, поэтому фоновые задачи
// разбираем после ответа, пока функция жива (до 300 с). Обещание отдаём Vercel до ответа:
// отданное после он не ждёт и замораживает функцию посреди запросов к TMDB. Недоделанное продолжит следующий
// запрос: экран переноса сам спрашивает, как дела, а раз в сутки приходит крон.
const BUDGET = 270_000;
const EVERY = 5_000; // пустую очередь чаще не проверяем

type App = Awaited<ReturnType<typeof createKinokubrik>>;
let started: Promise<App> | null = null;
let kickedAt = 0;
let working: Promise<unknown> | null = null;

async function start(): Promise<App> {
  const k = await createKinokubrik(loadConfig({ ...process.env, NODE_ENV: 'production' }));
  await k.app.ready();
  return k;
}

function background(k: App) {
  if (!working && Date.now() - kickedAt < EVERY) return;
  kickedAt = Date.now();
  return (working ??= k.jobs
    .run(BUDGET)
    .catch((e) => console.error('[jobs]', cleanMessage(e)))
    .finally(() => (working = null)));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  // задача ставится до ответа, поэтому к концу ответа она уже в очереди
  const finished = new Promise<void>((r) => res.once('close', r));
  let ready: App | undefined;
  waitUntil(finished.then(() => ready && background(ready)));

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
  ready = k;
  k.app.server.emit('request', req, res);
  await finished;
}
