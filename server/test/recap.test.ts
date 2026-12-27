import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap, type RecapEntry } from '../src/domain/recap.ts';

const e = (over: Partial<RecapEntry>): RecapEntry => ({
  workId: 'a', title: 'A', poster: null, watchedOn: '2026-03-01', rating: null, rewatch: false, liked: false,
  inCinema: false, runtimeMin: 120, genres: ['Драма'], countries: ['FR'], ...over,
});

test('итоги: считает фильмы, часы, месяцы и лучших', () => {
  const r = buildRecap(2026, [
    e({ workId: 'a', title: 'A', rating: 3, watchedOn: '2026-01-10' }),
    e({ workId: 'a', title: 'A', rating: 4.5, watchedOn: '2026-06-10', rewatch: true }),
    e({ workId: 'b', title: 'B', rating: 5, watchedOn: '2026-06-10', inCinema: true, genres: ['Комедия'], countries: ['JP'] }),
    e({ workId: 'c', title: 'C', rating: null, watchedOn: '2026-12-31', runtimeMin: null }),
    e({ workId: 'd', title: 'D', rating: 5, watchedOn: '2025-12-31' }), // другой год
  ]);
  assert.equal(r.films, 3);
  assert.equal(r.entries, 4);
  assert.equal(r.rewatches, 1);
  assert.equal(r.inCinema, 1);
  assert.equal(r.hours, 6);
  assert.equal(r.average, 4.17);
  assert.deepEqual(r.byMonth, [1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(r.topRated.map((t) => [t.title, t.rating]), [['B', 5], ['A', 4.5]]);
  assert.deepEqual(r.genres[0], { name: 'Драма', n: 2 });
  assert.deepEqual(r.busiestDay, { date: '2026-06-10', n: 2 });
});

test('итоги: дни недели, серия, перерыв, самый старый фильм', () => {
  const r = buildRecap(2026, [
    e({ workId: 'a', title: 'A', watchedOn: '2026-01-05', released: 1999 }), // понедельник
    e({ workId: 'b', title: 'B', watchedOn: '2026-01-06', released: 1953 }),
    e({ workId: 'c', title: 'C', watchedOn: '2026-01-07', released: null }),
    e({ workId: 'd', title: 'D', watchedOn: '2026-01-18', released: 2020 }), // воскресенье
  ]);
  assert.deepEqual(r.byWeekday, [1, 1, 1, 0, 0, 0, 1]);
  assert.deepEqual(r.streak, { days: 3, to: '2026-01-07' });
  assert.equal(r.gap, 10);
  assert.deepEqual(r.oldest, { workId: 'b', title: 'B', year: 1953 });
});

test('итоги: пустой год', () => {
  const r = buildRecap(2026, []);
  assert.equal(r.films, 0);
  assert.equal(r.average, null);
  assert.equal(r.busiestDay, null);
});
