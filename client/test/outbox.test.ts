import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox } from '../src/api/outbox.ts';
import { ApiError, type NewEntry } from '../src/api/types.ts';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const entry = (clientId: string): NewEntry => ({ clientId, workId: 'w', watchedOn: '2026-12-26', rating: 4, rewatch: false, liked: false, inCinema: false });
const show = { title: 'Сталкер', poster: null };

function setup(send: (e: NewEntry) => Promise<unknown>, store = memory()) {
  let changes = 0;
  const box = createOutbox({ store, key: 'k', send, onChange: () => changes++ });
  return { box, changes: () => changes, store };
}

for (const [name, err] of [
  ['нет сети', new TypeError('Failed to fetch')],
  ['сервер упал', new ApiError(500, 'internal', '')],
  ['сессия кончилась', new ApiError(401, 'auth', '')],
  ['слишком часто', new ApiError(429, 'rate', '')],
] as const) {
  test(`запись остаётся в очереди: ${name}`, async () => {
    const { box } = setup(async () => Promise.reject(err));
    box.add(entry('a'), show);
    await box.flush();
    assert.equal(box.list().length, 1);
    assert.equal(box.waiting(), true);
  });
}

test('отказ по существу: запись остаётся с причиной и не мешает следующей', async () => {
  const sent: string[] = [];
  const { box, changes } = setup(async (e) => {
    if (e.clientId === 'a') throw new ApiError(400, 'not-released', 'Ещё не вышло');
    sent.push(e.clientId);
  });
  box.add(entry('a'), show);
  box.add(entry('b'), show);
  await box.flush();
  assert.deepEqual(sent, ['b']);
  assert.deepEqual(box.list().map((x) => [x.entry.clientId, x.refused]), [['a', 'Ещё не вышло']]);
  assert.equal(box.waiting(), false);
  assert.equal(changes(), 1);
  box.retry('a');
  assert.equal(box.waiting(), true);
});

test('две отправки одновременно не дублируют запись', async () => {
  let n = 0;
  const { box } = setup(async () => {
    n++;
    await new Promise((r) => setTimeout(r, 5));
  });
  box.add(entry('a'), show);
  await Promise.all([box.flush(), box.flush()]);
  assert.equal(n, 1);
  assert.equal(box.list().length, 0);
});

test('запись, добавленная или отменённая во время отправки, не теряется и не воскресает', async () => {
  const sent: string[] = [];
  const { box } = setup(async (e) => {
    sent.push(e.clientId);
    if (e.clientId === 'a') {
      box.remove('b');
      box.add(entry('c'), show);
    }
  });
  box.add(entry('a'), show);
  box.add(entry('b'), show);
  await box.flush();
  assert.deepEqual(sent, ['a']);
  assert.deepEqual(box.list().map((x) => x.entry.clientId), ['c']);
});

test('испорченное хранилище не роняет приложение', () => {
  const store = memory();
  store.setItem('k', '{oops');
  assert.deepEqual(setup(async () => {}, store).box.list(), []);
  store.setItem('k', '{"a":1}');
  assert.deepEqual(setup(async () => {}, store).box.list(), []);
});
