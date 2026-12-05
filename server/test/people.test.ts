import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datingEntry, feedIsEmpty, goTogether, similarCount, visibleInFeed, type Attendee } from '../src/domain/people.ts';

const ready = { enabled: true, approved: true, paused: false };
const none = { count: 0, oldestAt: null };

test('знакомства: нет анкеты, проверка, пауза', () => {
  assert.equal(datingEntry(null, none, 5, 0).kind, 'no-profile');
  assert.equal(datingEntry({ ...ready, enabled: false }, none, 5, 0).kind, 'no-profile');
  assert.equal(datingEntry({ ...ready, approved: false }, none, 5, 0).kind, 'moderation');
  assert.equal(datingEntry({ ...ready, paused: true }, none, 5, 0).kind, 'paused');
});

test('знакомства: лимит — следующие анкеты через сутки после первой оценки', () => {
  const e = datingEntry(ready, { count: 12, oldestAt: new Date('2026-12-05T06:00:00Z') }, 5, 0);
  assert.deepEqual(e, { kind: 'limit', nextAt: '2026-12-06T06:00:00.000Z' });
});

test('знакомства: никого или готово', () => {
  assert.equal(datingEntry(ready, none, 0, 0).kind, 'nobody');
  assert.deepEqual(datingEntry(ready, { count: 10, oldestAt: new Date() }, 5, 1), { kind: 'ready', left: 2, mutualNew: 1 });
  assert.deepEqual(datingEntry(ready, none, 0, 2), { kind: 'ready', left: 0, mutualNew: 2 });
});

const a = (id: string, over: Partial<Attendee> = {}): Attendee => ({ userId: id, score: 0.5, onlySameEvent: false, blocked: false, swiped: false, datingReady: true, ...over });

test('«Идёте вместе?»: только если иду сам и моя анкета открыта', () => {
  assert.deepEqual(goTogether(false, true, [a('x')]), []);
  assert.deepEqual(goTogether(true, false, [a('x')]), []);
});

test('«Идёте вместе?»: без заблокированных, отвеченных и закрытых анкет; по совпадению; не больше трёх', () => {
  const r = goTogether(true, true, [
    a('blocked', { blocked: true, score: 0.99 }),
    a('swiped', { swiped: true, score: 0.98 }),
    a('closed', { datingReady: false, score: 0.97 }),
    a('low', { score: 0.2 }),
    a('nodata', { score: null }),
    a('top', { score: 0.9 }),
    a('mid', { score: 0.6 }),
  ]);
  assert.deepEqual(r.map((x) => x.userId), ['top', 'mid', 'low']);
});

test('«только на одном показе»: без общего показа анкета не видна', () => {
  assert.equal(visibleInFeed({ onlySameEvent: true }, 0), false);
  assert.equal(visibleInFeed({ onlySameEvent: true }, 1), true);
  assert.equal(visibleInFeed({ onlySameEvent: false }, 0), true);
});

test('лента пустая только без событий, друзей и анкеты', () => {
  const zero = { going: 0, goTogether: 0, screenings: 0, books: 0, friends: 0 };
  assert.equal(feedIsEmpty({ ...zero, dating: { kind: 'no-profile' } }), true);
  assert.equal(feedIsEmpty({ ...zero, dating: { kind: 'moderation' } }), false);
  assert.equal(feedIsEmpty({ ...zero, screenings: 1, dating: { kind: 'no-profile' } }), false);
});

test('«с похожим вкусом» — совпадение от 60%', () => {
  assert.equal(similarCount([0.9, 0.6, 0.59, null]), 2);
});
