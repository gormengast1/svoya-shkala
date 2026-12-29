import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap, recapYear, type RecapEntry } from '../src/domain/recap.ts';
import { moodsOf, themesOf } from '../src/domain/themes.ts';

const e = (over: Partial<RecapEntry>): RecapEntry => ({
  workId: 'a', title: 'A', poster: null, watchedOn: '2026-03-01', rating: null, rewatch: false, liked: false, inCinema: false, runtimeMin: 120,
  genres: ['Драма'], countries: ['FR'], released: null, directors: null, actors: null, keywords: [], vote: null, votes: null, ...over,
});
const END = '2027-01-05';
// двадцать старых фильмов: с ними уже можно говорить «впервые» и «обычно»
const PAST = Array.from({ length: 20 }, (_, i) => e({ workId: `p${i}`, watchedOn: null, released: 1970, directors: ['Старый'], genres: [i < 5 ? 'Драма' : 'Комедия'] }));

test('итоги: счёт, часы, лист и лучшее', () => {
  const r = buildRecap(2026, [
    e({ workId: 'b', title: 'B', rating: 5, watchedOn: '2026-06-10', inCinema: true, released: 2026 }),
    e({ workId: 'a', rating: 3, watchedOn: '2026-01-10' }),
    e({ workId: 'a', rating: 4.5, watchedOn: '2026-06-10', rewatch: true }),
    e({ workId: 'c', rating: null, watchedOn: '2026-12-31', runtimeMin: null }),
    e({ workId: 'f', rating: 2, watchedOn: '2026-12-31' }),
    e({ workId: 'd', rating: 5, watchedOn: '2025-12-31' }), // другой год
  ], END);
  assert.deepEqual([r.films, r.entries, r.rewatches, r.inCinema, r.hours, r.average], [4, 5, 1, 1, 8, 3.63]);
  assert.deepEqual(r.log.map((x) => x.id), ['a', 'b', 'a', 'c', 'f']);
  assert.equal(r.works.a!.rating, 4.5);
  assert.deepEqual(r.best, ['b', 'a']); // двойка в лучшие не попадает
  assert.deepEqual(r.bestNew, ['b']);
  assert.deepEqual(r.busiest, { date: '2026-06-10', n: 2 });
  assert.deepEqual(r.changed, [{ id: 'a', was: 3, now: 4.5 }]);
});

test('итоги: прошлый год на то же число, пока год идёт', () => {
  const rows = [e({ watchedOn: '2025-02-01' }), e({ workId: 'b', watchedOn: '2025-11-01' }), e({ watchedOn: '2026-01-01' })];
  assert.deepEqual(buildRecap(2026, rows, '2026-03-01').past, { films: 1, whole: false });
  assert.deepEqual(buildRecap(2026, rows, END).past, { films: 2, whole: true });
  assert.equal(buildRecap(2025, rows, END).past, null);
});

test('итоги: дни недели, серия и перерыв', () => {
  const r = buildRecap(2026, ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-18'].map((watchedOn, i) => e({ workId: `${i}`, watchedOn })), END);
  assert.deepEqual(r.byWeekday, [1, 1, 1, 0, 0, 0, 1]);
  assert.deepEqual(r.streak, { from: '2026-01-05', to: '2026-01-07', days: 3 });
  assert.deepEqual(r.gap, { from: '2026-01-08', to: '2026-01-17', days: 10 });
  assert.equal(buildRecap(2026, [e({ watchedOn: '2026-01-05' }), e({ watchedOn: '2026-01-06' })], END).streak, null);
});

test('итоги: открытия, эпоха и жанры сравниваем с виденным раньше', () => {
  const now = ['x', 'y', 'z', 'w', 'v'].map((id, i) => e({ workId: id, rating: 4, released: 1990 + i, directors: [i < 2 ? 'Новый' : 'Старый'], countries: [i ? 'FR' : 'GE'] }));
  const r = buildRecap(2026, [...PAST, ...now], END);
  assert.deepEqual(r.found, [{ name: 'Новый', ids: ['x', 'y'], average: 4 }]);
  assert.deepEqual(r.countries.map((c) => [c.name, c.first]), [['FR', false], ['GE', true]]);
  assert.deepEqual([r.era!.median, r.era!.before], [1992, 1970]);
  assert.deepEqual([r.genres[0]!.share, r.genres[0]!.before], [100, 25]);

  // прошлого почти нет: «впервые» было бы всё подряд
  const fresh = buildRecap(2026, now, END);
  assert.deepEqual([fresh.found, fresh.countries.some((c) => c.first), fresh.era!.before, fresh.genres[0]!.before], [[], false, null, null]);
});

test('итоги: передумал, если раньше оценка была другой', () => {
  const r = buildRecap(2026, [
    e({ workId: 'a', rating: 2, watchedOn: null }), e({ workId: 'a', rating: 4, watchedOn: '2026-02-02', rewatch: true }),
    e({ workId: 'b', rating: 3, watchedOn: '2020-02-02' }), e({ workId: 'b', rating: 3, watchedOn: '2026-02-02', rewatch: true }),
  ], END);
  assert.deepEqual(r.changed, [{ id: 'a', was: 2, now: 4 }]);
});

test('итоги: я и остальные, темы и настроения', () => {
  const r = buildRecap(2026, [
    e({ workId: 'a', rating: 5, vote: 6, votes: 900, keywords: ['Loneliness', 'melancholy', 'isolation'] }),
    e({ workId: 'b', rating: 2, vote: 8, votes: 90, keywords: ['loneliness', 'tragic'] }),
    e({ workId: 'c', rating: 5, vote: 2, votes: 3, keywords: ['solitude', 'somber', 'неизвестное слово'] }), // голосов мало, сравнивать не с чем
    e({ workId: 'd', keywords: null }),
  ], END);
  assert.deepEqual(r.above, [{ id: 'a', mine: 5, all: 3 }]);
  assert.deepEqual(r.below, [{ id: 'b', mine: 2, all: 4 }]);
  assert.deepEqual(r.rare, { id: 'b', votes: 90 }); // у «c» три голоса: это не редкость, а пустая карточка
  assert.deepEqual(r.themes, [{ name: 'Одиночество', ids: ['a', 'b', 'c'] }]);
  assert.deepEqual(r.moods, [{ name: 'грустное', ids: ['a', 'b', 'c'] }]);
  assert.equal(r.waiting, 1);
  assert.deepEqual([themesOf(['xyz']), moodsOf([])], [[], []]);
});

test('итоги: без голосов в TMDB самого редкого нет', () => {
  assert.equal(buildRecap(2026, [e({ votes: 0 }), e({ workId: 'b', votes: 9 }), e({ workId: 'c' })], END).rare, null);
  assert.deepEqual(buildRecap(2026, [e({ votes: 0 }), e({ workId: 'b', votes: 10 })], END).rare, { id: 'b', votes: 10 });
});

test('итоги: пустой год', () => {
  const r = buildRecap(2026, [], END);
  assert.deepEqual([r.films, r.average, r.busiest, r.streak, r.era, r.edges.longest, r.past], [0, null, null, null, null, null, null]);
});

test('итоги с профиля: весь январь ведут в прошлый год, если в нём что-то есть', () => {
  const y = (year: number, n = 1, books = 0) => ({ year, n, books });
  const at = (m: number, d = 1) => new Date(2027, m - 1, d, 0, 5);
  assert.equal(recapYear([y(2026)], new Date(2026, 11, 31, 23, 59)), 2026);
  assert.equal(recapYear([y(2026, 0, 2)], at(1)), 2026);
  assert.equal(recapYear([y(2027), y(2026)], at(1, 31)), 2026);
  assert.equal(recapYear([y(2027), y(2026)], at(2)), 2027);
  assert.equal(recapYear([y(2024), y(2026, 0, 0)], at(1)), 2027);
  assert.equal(recapYear([], at(1)), 2027);
  assert.equal(recapYear(null, at(1)), 2026);
});
