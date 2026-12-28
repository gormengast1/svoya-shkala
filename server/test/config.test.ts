import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, readerFor } from '../src/config.ts';
import { createTmdb } from '../src/services/tmdb.ts';

test('настройки: на Vercel хватает базы, бота и TMDB', () => {
  const env = { DATABASE_URL: 'postgres://x', BOT_TOKEN: ' 1:a \n', TMDB_TOKEN: 'k', ADMIN_TG_ID: '', VERCEL_PROJECT_PRODUCTION_URL: 'kino.vercel.app' };
  const c = loadConfig(env);
  assert.equal(c.BOT_TOKEN, '1:a');
  assert.equal(c.MINI_APP_URL, 'https://kino.vercel.app/');
  assert.ok(c.SESSION_SECRET.length >= 32 && c.SESSION_SECRET !== c.WEBHOOK_SECRET);
  assert.match(c.WEBHOOK_SECRET, /^[\w-]{1,256}$/); // такие принимает Telegram
  assert.throws(() => loadConfig({ ...env, BOT_TOKEN: '' }), /BOT_TOKEN/);
});

test('читалка: по умолчанию выключена, admin пускает одного автора, без CSP не включается', () => {
  const env = { DATABASE_URL: 'postgres://x', BOT_TOKEN: '1:a', TMDB_TOKEN: 'k', ADMIN_TG_ID: '7', VERCEL_PROJECT_PRODUCTION_URL: 'kino.vercel.app' };
  const allowed = (more: object) => [7, 8].map((id) => readerFor(loadConfig({ ...env, ...more }), id));
  assert.deepEqual(allowed({}), [false, false]);
  assert.deepEqual(allowed({ READER: 'admin' }), [true, false]);
  assert.deepEqual(allowed({ READER: 'admin', ADMIN_TG_ID: '' }), [false, false]);
  assert.deepEqual(allowed({ READER: 'all' }), [true, true]);
  // свой сервер с Caddy: запрета скриптов на странице нет
  assert.deepEqual(allowed({ READER: 'all', VERCEL_PROJECT_PRODUCTION_URL: '', PUBLIC_URL: 'https://x.uz', MINI_APP_URL: 'https://x.uz/app/' }), [false, false]);
});

test('TMDB: короткий ключ идёт в адрес, длинный токен в заголовок', async () => {
  const calls: [string, Record<string, string>][] = [];
  const fake = (async (u: URL, o: { headers: Record<string, string> }) => {
    calls.push([String(u), o.headers]);
    return Response.json({ results: [] });
  }) as unknown as typeof fetch;
  await createTmdb('a'.repeat(32), fake).trending();
  await createTmdb('eyJ.long.token', fake).trending();
  assert.match(calls[0]![0], /api_key=a{32}/);
  assert.equal(calls[0]![1].Authorization, undefined);
  assert.doesNotMatch(calls[1]![0], /api_key/);
  assert.equal(calls[1]![1].Authorization, 'Bearer eyJ.long.token');
});
