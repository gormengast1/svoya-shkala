import { mkdir, rm, writeFile, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setupBots } from './bot/setup.ts';
import { bundle } from './bundle.ts';
import { loadConfig } from './config.ts';
import { createDb } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { openEveryone } from './services/openProfile.ts';

// Сборка для Vercel (Build Output API): страница из client/dist и сервер одной функцией.
// На боевой выкладке ещё применяет миграции и настраивает бота, поэтому руками ничего делать не надо.
// Чужой скрипт на странице не запустится и данные наружу не отправит. Встроить её может только Telegram Web.
const CSP = [
  "default-src 'self'", "script-src 'self' https://telegram.org", "style-src 'self' 'unsafe-inline' blob:", "img-src 'self' https: data: blob:",
  "font-src 'self' blob: data:", 'frame-src blob:', // глава книги в читалке: отдельная страница из памяти телефона
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self' https://*.telegram.org",
].join('; ');

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = `${root}.vercel/output`;
const fn = `${out}/functions/api.func`;

await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp(`${root}client/dist`, `${out}/static`, { recursive: true, filter: (f) => !f.endsWith('.map') });
await bundle(`${fn}/index.js`);
await writeFile(`${fn}/package.json`, '{"type":"commonjs"}');
await writeFile(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.js', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 300, regions: ['fra1'] }),
);
await writeFile(
  `${out}/config.json`,
  JSON.stringify({
    version: 3,
    routes: [
      { src: '/assets/(.*)', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
      { src: '/(.*)', headers: { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-robots-tag': 'noindex', 'content-security-policy': CSP }, continue: true },
      { src: '/(v1|tg)/.*', dest: '/api' },
      { src: '/health', dest: '/api' },
      { handle: 'filesystem' },
    ],
    // второй будит вечерние напоминания (reminders.daily)
    crons: [{ path: '/health', schedule: '10 23 * * *' }, { path: '/health', schedule: '5 13 * * *' }],
  }),
);
console.log('Собрано для Vercel');

if (process.env.VERCEL_ENV === 'production') {
  let config;
  try {
    config = loadConfig({ ...process.env, NODE_ENV: 'production' });
  } catch (e) {
    // страница откроется, а сервер ответит «ещё настраивается»
    console.warn(`Без базы и бота: ${(e as Error).message}`);
  }
  if (config) {
    await migrateDb(process.env.DATABASE_URL_UNPOOLED || config.DATABASE_URL);
    console.log('Миграции применены');
    if (config.ADMIN_TG_ID) {
      const { db, pool } = createDb(config.DATABASE_URL);
      console.log(`Открыто профилей: ${await openEveryone(db).finally(() => pool.end())}`);
    }
    console.log(`Бот @${await setupBots(config)} открывает ${config.MINI_APP_URL}`);
  }
}
