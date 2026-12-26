import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeness, moveRating, peersByStep, type PeerWork } from '../src/domain/peers.ts';

const NOW = Date.parse('2026-12-26');
const w = (id: string, over: Partial<PeerWork> = {}): PeerWork => ({
  id, title: id, year: 2000, poster: null, rating: 4, genres: null, directors: null, watchedOn: null, liked: false, ...over,
});
const target = { id: 'me', year: 1979, genres: ['Драма', 'Фантастика'], directors: ['Тарковский'] };

test('наравне: каждый фильм на своём шаге, сам фильм не показываем', () => {
  const rows = peersByStep(target, [w('a'), w('b', { rating: 0.5 }), w('me')], 12, NOW);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows[7]!.map((x) => x.id), ['a']);
  assert.deepEqual(rows[0]!.map((x) => x.id), ['b']);
});

test('наравне: сначала тот же режиссёр, потом похожие и недавние', () => {
  const rows = peersByStep(target, [
    w('давно'),
    w('недавно', { watchedOn: '2026-12-01' }),
    w('жанр', { genres: ['Драма', 'Фантастика'], year: 1979 }),
    w('режиссёр', { directors: ['Тарковский'] }),
  ], 3, NOW);
  assert.deepEqual(rows[7]!.map((x) => x.id), ['режиссёр', 'жанр', 'недавно']);
});

test('наравне: порядок не зависит от порядка строк из базы', () => {
  const list = ['c', 'a', 'b'].map((id) => w(id));
  const ids = (l: PeerWork[]) => peersByStep(target, l, 12, NOW)[7]!.map((x) => x.id);
  assert.deepEqual(ids(list), ids([...list].reverse()));
});

test('наравне: пустые жанры и год не дают NaN', () => {
  assert.equal(closeness({ id: 'x', year: null, genres: null, directors: null }, w('a', { year: null }), NOW), 0);
});

test('перенос оценки на шкале: снять, поставить, сменить', () => {
  const c = [0, 0, 0, 0, 0, 0, 0, 2, 1, 0];
  assert.deepEqual(moveRating(c, 4, 4.5), [0, 0, 0, 0, 0, 0, 0, 1, 2, 0]);
  assert.deepEqual(moveRating(c, 4, null), [0, 0, 0, 0, 0, 0, 0, 1, 1, 0]);
  assert.deepEqual(moveRating(c, null, 0.5), [1, 0, 0, 0, 0, 0, 0, 2, 1, 0]);
  assert.deepEqual(moveRating([], null, 5), [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
});
