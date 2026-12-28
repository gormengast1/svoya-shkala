import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InitDataError, signInitData, validateInitData } from '../src/auth/initData.ts';
import { issueSession, readSession } from '../src/auth/session.ts';
import { parseCsv } from '../src/import/csv.ts';
import { isLetterboxdFile, parseLetterboxd, parseLetterboxdLists } from '../src/import/letterboxd.ts';
import { parseGoodreads } from '../src/import/goodreads.ts';
import { bestMatch, titleSimilarity } from '../src/import/matching.ts';

const TOKEN = '123456:TEST-token';

function makeInitData(authDate: number): string {
  const p = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'AAH',
    user: JSON.stringify({ id: 42, first_name: 'Равшан', language_code: 'ru' }),
  });
  p.set('hash', signInitData(p, TOKEN));
  return p.toString();
}

test('initData: верная подпись принимается', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const r = validateInitData(makeInitData(now.getTime() / 1000 - 60), TOKEN, { now });
  assert.equal(r.user.id, 42);
  assert.equal(r.user.first_name, 'Равшан');
});

test('initData: подделка и старые данные отклоняются', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const raw = makeInitData(now.getTime() / 1000 - 60).replace('42', '43');
  assert.throws(() => validateInitData(raw, TOKEN, { now }), (e) => e instanceof InitDataError && e.code === 'bad-signature');
  const old = makeInitData(now.getTime() / 1000 - 3 * 86400);
  assert.throws(() => validateInitData(old, TOKEN, { now }), (e) => e instanceof InitDataError && e.code === 'expired');
  assert.throws(() => validateInitData(makeInitData(now.getTime() / 1000), 'другой:токен', { now }));
});

test('сессия: подпись и срок', () => {
  const secret = 'x'.repeat(40);
  const t = issueSession('u1', secret, 0);
  assert.equal(readSession(t, secret, 1000)?.uid, 'u1');
  assert.equal(readSession(t, 'y'.repeat(40), 1000), null);
  assert.equal(readSession(t, secret, 8 * 24 * 3600 * 1000), null);
  assert.equal(readSession(t.replace(/^./, 'A'), secret, 1000), null);
});

test('CSV: кавычки, запятые и переносы внутри полей', () => {
  const rows = parseCsv('﻿a,b\r\n"x, y","строка\n""два"""\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'строка\n"два"']]);
});

test('Letterboxd: дневник, рецензия, оценка без дневника, Хочу', () => {
  const films = parseLetterboxd({
    'diary.csv':
      'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n' +
      '2026-11-22,Stalker,1979,https://boxd.it/a,5,Yes,"зал, ilhom",2026-11-22\n' +
      '2023-05-01,Fallen Leaves,2023,https://boxd.it/b,4,,,2023-04-30\n',
    'reviews.csv':
      'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n' +
      '2026-11-22,Stalker,1979,https://boxd.it/a,5,Yes,"Четвёртый раз, и опять другой фильм",,2026-11-22\n',
    'ratings.csv': 'Date,Name,Year,Letterboxd URI,Rating\n2020-01-01,Tulpan,2008,https://boxd.it/c,4.5\n',
    'watchlist.csv': 'Date,Name,Year,Letterboxd URI\n2026-01-01,Ariel,1988,https://boxd.it/d\n',
  });
  const by = Object.fromEntries(films.map((f) => [f.title, f]));
  assert.equal(by['Stalker']!.entries[0]!.rewatch, true);
  assert.equal(by['Stalker']!.entries[0]!.review, 'Четвёртый раз, и опять другой фильм');
  assert.deepEqual(by['Stalker']!.entries[0]!.tags, ['зал', 'ilhom']);
  assert.equal(by['Fallen Leaves']!.entries[0]!.watchedOn, '2023-04-30');
  assert.deepEqual(by['Tulpan']!.entries, [{ watchedOn: null, rating: 4.5, rewatch: false, review: null, tags: [] }]);
  assert.equal(by['Ariel']!.want, true);
});

test('Letterboxd: списки из папки, длинное обрезается, чужие файлы не берём', () => {
  const films = Array.from({ length: 503 }, (_, i) => `${i + 1},Film ${i + 1},2001,https://boxd.it/x,`).join('\r\n');
  const lists = parseLetterboxdLists({
    'letterboxd-me/diary.csv': 'Date,Name\n',
    'letterboxd-me/lists/long.csv': `Letterboxd list export v7\r\nDate,Name,Tags,URL,Description\r\n2024-01-01,${'Я'.repeat(90)},"a, b",https://boxd.it/L,"<a href=""x"">Любимое</a> &amp; 5 < 6"\r\n\r\nPosition,Name,Year,URL,Description\r\n${films}`,
    'letterboxd-me/lists/broken.csv': 'что-то другое',
    'letterboxd-me/lists/no-about.csv': 'Position,Name,Year,URL,Description\n2,B,2002,,\n1,A,2001,,',
    'lists/чужой.csv': 'Position,Name,Year,URL,Description\n1,C,2001,,',
  });
  assert.deepEqual(lists.map((l) => [[...l.title].length, l.key, l.note, l.cut, l.films.length]), [[80, 'https://boxd.it/L', 'Любимое & 5 < 6', 3, 500], [8, 'no-about.csv', null, 0, 2]]);
  assert.deepEqual(lists[1]!.films.map((f) => f.title), ['A', 'B']); // по местам, а не как в файле
  const byTitle = parseLetterboxd({ 'watched.csv': 'Date,Name,Year,Letterboxd URI\n2024-01-01,A,2001,https://boxd.it/a\n' }, lists);
  const a = byTitle.filter((f) => f.title === 'A');
  assert.deepEqual([a.length, a[0]!.entries.length, a[0]!.lists], [1, 1, [{ key: 'no-about.csv', at: 0, note: null }]]);
  assert.equal(isLetterboxdFile('deleted/lists/x.csv'), false);
  assert.equal(isLetterboxdFile('lists/x.csv'), true);
});

test('Goodreads: ISBN, даты, полки, статус', () => {
  const [b] = parseGoodreads(
    'Book Id,Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review,Read Count\n' +
      '1,The Catcher in the Rye,J.D. Salinger,"=""0316769487""","=""9780316769488""",0,277,2001,1951,,2026/11/03,"currently-reading, клуб",currently-reading,,0\n',
  );
  assert.ok(b);
  assert.equal(b.isbn13, '9780316769488');
  assert.equal(b.year, 1951);
  assert.equal(b.rating, null);
  assert.equal(b.status, 'reading');
  assert.equal(b.dateAdded, '2026-11-03');
  assert.deepEqual(b.shelves, ['клуб']);
});

test('сопоставление: название и год, ниже порога — не нашлось', () => {
  assert.equal(titleSimilarity('The Stalker', 'Stalker'), 1);
  const c = [
    { id: '1', title: 'Сталкер', originalTitle: 'Stalker', year: 1979 },
    { id: '2', title: 'Stalker', year: 2010 },
  ];
  assert.equal(bestMatch('Stalker', 1979, c)?.candidate.id, '1');
  assert.equal(bestMatch('Совсем другое кино', 1979, c), null);
});

test('Letterboxd: просмотр в дневнике без оценки получает оценку из ratings.csv', () => {
  const [f] = parseLetterboxd({
    'diary.csv': 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2024-01-01,Ariel,1988,https://boxd.it/x,,,,2024-01-01\n',
    'ratings.csv': 'Date,Name,Year,Letterboxd URI,Rating\n2024-01-02,Ariel,1988,https://boxd.it/y,4\n',
  });
  assert.equal(f!.entries[0]!.rating, 4);
});
