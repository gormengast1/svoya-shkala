import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GrammyError } from 'grammy';
import { createMainBot, plainName } from '../src/bot/bots.ts';
import type { Config } from '../src/config.ts';
import type { Db } from '../src/db/client.ts';
import { isLetterboxdFile } from '../src/import/letterboxd.ts';

// То, что нашёл аудит 27 декабря: каждое однажды было сломано. То, чему нужна база, в db.test.ts.

test('бот: в группе молчит, отказ Telegram не заставляет присылать сообщение снова', async () => {
  const db = { query: { users: { findFirst: async () => null } } } as unknown as Db;
  const { bot } = createMainBot({ BOT_TOKEN: '1:x', MINI_APP_URL: 'https://x.uz/', ADMIN_TG_ID: 5 } as Config, db);
  bot.botInfo = { id: 1, is_bot: true, first_name: 'К', username: 'k_bot' } as never;
  let refuse = 0;
  const sent: number[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    if (refuse) throw new GrammyError('нет', { ok: false, error_code: refuse, description: 'нет' }, method, payload);
    sent.push((payload as { chat_id: number }).chat_id);
    return { ok: true, result: {} } as never;
  });
  const write = (chat: object, from: number, text: string) =>
    bot.handleUpdate({ update_id: 1, message: { message_id: 1, date: 1, chat, from: { id: from, is_bot: false, first_name: 'Т' }, text, entities: [{ type: 'bot_command', offset: 0, length: text.length }] } } as never);

  await write({ id: -100, type: 'supergroup', title: 'Группа' }, 7, '/start@k_bot');
  await write({ id: -100, type: 'supergroup', title: 'Группа' }, 5, '/stats@k_bot'); // автор, но при всех
  assert.deepEqual(sent, []);
  await write({ id: 7, type: 'private', first_name: 'Т' }, 7, '/start');
  assert.deepEqual(sent, [7]);
  refuse = 400;
  await write({ id: 7, type: 'private', first_name: 'Т' }, 7, '/start');
  refuse = 502; // а сбой на стороне Telegram пусть повторит
  await assert.rejects(write({ id: 7, type: 'private', first_name: 'Т' }, 7, '/start'));
});

test('архив: берём только файлы Letterboxd', () => {
  assert.deepEqual(
    ['diary.csv', 'letterboxd-me/likes/films.csv', 'deleted/diary.csv', 'x.csv', 'notdiary.csv', '__MACOSX/diary.csv'].filter(isLetterboxdFile),
    ['diary.csv', 'letterboxd-me/likes/films.csv'],
  );
});

test('бот: имя человека в сообщении не становится ссылкой', () => {
  assert.equal(plainName('Аня t.me/scam @evil /start https://a.uz'), 'Аня t me scam evil start https a uz');
  assert.equal(plainName("Oʻtkir O'Neil-Smith"), "Oʻtkir O'Neil-Smith");
  assert.equal(plainName('...'), '…');
});
