import { mkdir, rm, writeFile, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { setupBots } from './bot/setup.ts';
import { loadConfig } from './config.ts';
import { migrateDb } from './db/migrate.ts';

// Сборка для Vercel (Build Output API): страница из client/dist и сервер одной функцией.
// На боевой выкладке ещё применяет миграции и настраивает бота, поэтому руками ничего делать не надо.
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = `${root}.vercel/output`;
const fn = `${out}/functions/api.func`;

await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp(`${root}client/dist`, `${out}/static`, { recursive: true, filter: (f) => !f.endsWith('.map') });
await build({
  entryPoints: [`${root}server/src/vercel.ts`],
  outfile: `${fn}/index.js`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['pg-native'],
  footer: { js: 'module.exports = module.exports.default;' },
});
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
      { src: '/(.*)', headers: { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-robots-tag': 'noindex' }, continue: true },
      { src: '/(v1|tg)/.*', dest: '/api' },
      { src: '/health', dest: '/api' },
      { handle: 'filesystem' },
    ],
    crons: [{ path: '/health', schedule: '10 23 * * *' }],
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
    console.log(`Бот @${await setupBots(config)} открывает ${config.MINI_APP_URL}`);
  }
}
