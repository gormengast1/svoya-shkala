import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLetterboxd, pickLetterboxdFiles } from '../src/import/letterboxd.ts';
import { createTmdb, directorsOf } from '../src/services/tmdb.ts';

// Случаи, найденные на настоящем экспорте (26 дек. 2026, 4 890 фильмов).

const DIARY = 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n';
const RATINGS = 'Date,Name,Year,Letterboxd URI,Rating\n';

test('Letterboxd: переоценка без нового просмотра побеждает старую оценку из дневника', () => {
  const [f] = parseLetterboxd({
    'diary.csv': `${DIARY}2023-01-10,The Menu,2022,u,3.5,,,2023-01-06\n2023-05-10,The Menu,2022,u,4,Yes,,2023-05-06\n`,
    'ratings.csv': `${RATINGS}2024-01-21,The Menu,2022,u,3\n`,
  });
  assert.deepEqual(f!.entries.map((e) => [e.watchedOn, e.rating, e.ratingThen]), [['2023-01-06', 3.5, undefined], ['2023-05-06', 3, 4]]);
});

test('Letterboxd: «Нравится» из likes/films.csv', () => {
  const films = parseLetterboxd({
    'watched.csv': 'Date,Name,Year,Letterboxd URI\n2023-01-01,A,2000,u\n2023-01-01,B,2001,u\n',
    'likes/films.csv': 'Date,Name,Year,Letterboxd URI\n2023-01-01,B,2001,u\n2023-01-01,Нет такого,1999,u\n',
  });
  assert.deepEqual(films.map((f) => [f.title, f.liked]), [['A', false], ['B', true]]);
});

test('Letterboxd: четыре любимых из профиля, остальное из него не берём', () => {
  const films = parseLetterboxd({
    'watched.csv': 'Date,Name,Year,Letterboxd URI\n2023-01-01,A,2000,https://boxd.it/a\n2023-01-01,B,2001,https://boxd.it/b\n',
    'profile.csv': 'Username,Email Address,Favorite Films\nme,me@example.com,"https://boxd.it/b, https://boxd.it/нет, https://boxd.it/a"\n',
  });
  assert.deepEqual(films.map((f) => [f.title, f.favorite]), [['A', 2], ['B', 0]]);
  assert.ok(!JSON.stringify(films).includes('example.com'));
});

test('Letterboxd: удалённые записи не возвращаются, перепакованный архив читается', () => {
  const plain = pickLetterboxdFiles({ 'watched.csv': 'w', 'deleted/diary.csv': 'x', 'orphaned/reviews.csv': 'x', 'likes/films.csv': 'l' });
  assert.deepEqual(plain, { 'watched.csv': 'w', 'likes/films.csv': 'l' });
  const wrapped = pickLetterboxdFiles({ '__MACOSX/lb/diary.csv': 'x', 'lb/deleted/diary.csv': 'x', 'lb/diary.csv': 'd', 'lb/likes/films.csv': 'l' });
  assert.deepEqual(wrapped, { 'diary.csv': 'd', 'likes/films.csv': 'l' });
  assert.deepEqual(pickLetterboxdFiles({ 'deleted/diary.csv': 'x' }), {});
});

test('TMDB: временный сбой повторяем, постоянный нет', async () => {
  const answers = [new Response('', { status: 429, headers: { 'retry-after': '2' } }), new Response('', { status: 502 }), Response.json({ results: [] })];
  const pauses: number[] = [];
  let calls = 0;
  const tmdb = createTmdb('t', (async () => answers[calls++]!) as typeof fetch, async (ms) => void pauses.push(ms));
  assert.deepEqual(await tmdb.searchMovie('x'), []);
  assert.deepEqual([calls, pauses], [3, [2000, 1000]]);

  let once = 0;
  const gone = createTmdb('t', (async () => (once++, new Response('', { status: 404 }))) as typeof fetch, async () => {});
  await assert.rejects(gone.movie(1), /404/);
  assert.equal(once, 1);
});

test('режиссёры: только Director, без повторов', () => {
  assert.deepEqual(directorsOf({ credits: { crew: [{ job: 'Director', name: 'A' }, { job: 'Writer', name: 'B' }, { job: 'Director', name: 'C' }, { job: 'Director', name: 'A' }] } }), ['A', 'C']);
  assert.deepEqual(directorsOf({}), []);
});
