import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundle } from '../src/bundle.ts';

// Проверяем не исходники, а собранный файл: 27 декабря бот молчал из-за сборки, хотя все
// тесты проходили. Telegram подменён на уровне https, до него запрос должен дойти.
const require = createRequire(import.meta.url);
const https = require('node:https') as typeof import('node:https');
const real = https.request;
const calls: { method: string; body: string }[] = [];
let dir: string;
let server: http.Server;
let telegram: http.Server;
let answer = true;
let blocked = false;
const held: { before: boolean; promise: Promise<unknown> }[] = []; // что отдали Vercel в waitUntil
let reply: http.ServerResponse;

const listen = (s: http.Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));

before(async () => {
  telegram = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const method = req.url!.split('/').pop()!;
      calls.push({ method, body });
      if (!answer) return res.writeHead(502).end('{"ok":false,"error_code":502,"description":"Bad Gateway"}');
      if (blocked && method === 'sendMessage') return res.writeHead(403).end('{"ok":false,"error_code":403,"description":"Forbidden: bot was blocked by the user"}');
      const result = method === 'getMe' ? { id: 1, is_bot: true, first_name: 'К', username: 'k_bot' } : { message_id: 1, date: 1, chat: { id: 5, type: 'private' } };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true, result }));
    });
  });
  const port = await listen(telegram);
  https.request = ((o: http.RequestOptions, cb: (r: http.IncomingMessage) => void) => {
    assert.equal(o.hostname ?? o.host, 'api.telegram.org');
    return http.request({ method: o.method, path: o.path, headers: o.headers, host: '127.0.0.1', port }, cb);
  }) as typeof https.request;

  Object.assign(process.env, {
    DATABASE_URL: 'postgres://x@127.0.0.1:1/x', BOT_TOKEN: '1:T', TMDB_TOKEN: 'a'.repeat(32), ACCESS: 'all',
    PUBLIC_URL: 'https://x.uz', MINI_APP_URL: 'https://x.uz/', SESSION_SECRET: 's'.repeat(32), WEBHOOK_SECRET: 'w'.repeat(32),
  });
  dir = await mkdtemp(join(tmpdir(), 'kk-bundle-'));
  await writeFile(join(dir, 'package.json'), '{"type":"commonjs"}');
  await bundle(join(dir, 'index.js'));
  (globalThis as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] = {
    get: () => ({ waitUntil: (promise: Promise<unknown>) => void held.push({ before: !reply.writableEnded, promise }) }),
  };
  const handler = require(join(dir, 'index.js'));
  server = http.createServer((req, res) => handler(req, (reply = res)));
  await listen(server);
});
after(async () => {
  https.request = real;
  server.closeAllConnections();
  server.close();
  telegram.closeAllConnections();
  telegram.close();
  await rm(dir, { recursive: true, force: true });
  setImmediate(() => process.exit()); // фоновые задачи ещё стучатся в базу, которой нет
});

const hook = (text: string) =>
  fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/tg/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'w'.repeat(32) },
    body: JSON.stringify({
      update_id: 1,
      message: { message_id: 1, date: 1, chat: { id: 5, type: 'private' }, from: { id: 5, is_bot: false, first_name: 'А' }, text, entities: [{ type: 'bot_command', offset: 0, length: text.length }] },
    }),
    signal: AbortSignal.timeout(15_000),
  });

test('собранный сервер: Telegram молчит, вебхук отвечает ошибкой, а не висит', { timeout: 20_000 }, async () => {
  answer = false;
  assert.equal((await hook('/start')).status, 500);
  assert.ok(calls.some((c) => c.method === 'getMe')); // запрос из сборки уходит
});

test('собранный сервер: бот отвечает на /start', { timeout: 20_000 }, async () => {
  answer = true;
  calls.length = 0;
  assert.equal((await hook('/start')).status, 200);
  assert.ok(calls.find((c) => c.method === 'sendMessage')?.body.includes('https://x.uz/'));
});

test('собранный сервер: бота заблокировали, Telegram не должен повторять сообщение', { timeout: 20_000 }, async () => {
  blocked = true;
  calls.length = 0;
  assert.equal((await hook('/start')).status, 200);
  assert.ok(calls.some((c) => c.method === 'sendMessage'));
});

test('собранный сервер: фоновую работу отдаём Vercel до ответа', { timeout: 20_000 }, async () => {
  held.length = 0;
  const { port } = server.address() as AddressInfo;
  await fetch(`http://127.0.0.1:${port}/health`);
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(held.map((h) => h.before), [true]);
});
