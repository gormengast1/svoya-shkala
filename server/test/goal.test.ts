import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalPace, goalYear } from '../src/domain/goal.ts';
import { SIZES, sizeOf } from '../src/domain/bookSize.ts';

const g = { year: 2026, books: 24, done: 0, before: 0, since: '2025-12-20' };

test('цель: темп с начала года и со дня, когда её поставили', () => {
  assert.deepEqual(goalPace(g, '2025-12-25'), { kind: 'soon' });
  assert.deepEqual(goalPace({ ...g, done: 14 }, '2026-07-02'), { kind: 'ahead', by: 2, left: 10, everyDays: 18 });
  assert.equal(goalPace({ ...g, done: 11 }, '2026-07-02').kind, 'even');
  assert.deepEqual(goalPace({ ...g, done: 10 }, '2026-07-02'), { kind: 'behind', by: 1, left: 14, everyDays: 13 });
  assert.equal(goalPace({ ...g, done: 24 }, '2026-07-02').kind, 'reached');
  // поставил 2 июля, прочитав до этого одну: в тот же день не отстаёт
  assert.equal(goalPace({ ...g, done: 1, before: 1, since: '2026-07-02' }, '2026-07-02').kind, 'even');
  // последний день и просроченный год не ломают счёт
  assert.deepEqual(goalPace({ ...g, done: 20 }, '2026-12-31'), { kind: 'behind', by: 3, left: 4, everyDays: 1 });
  assert.equal(goalPace({ ...g, done: 20 }, '2027-02-01').kind, 'behind');
});

test('цель: в конце декабря предлагаем следующий год', () => {
  assert.deepEqual(['2026-12-14', '2026-12-15', '2026-01-01'].map(goalYear), [2026, 2027, 2026]);
});

test('объём: каждая книга ровно в одной группе', () => {
  assert.deepEqual([1, 150, 151, 350, 351, 500, 501, 9000].map(sizeOf), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(sizeOf(null), -1);
  for (let i = 1; i < SIZES.length; i++) assert.equal(SIZES[i]![0], SIZES[i - 1]![1] + 1);
});
