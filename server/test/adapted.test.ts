import { test } from 'node:test';
import assert from 'node:assert/strict';
import { booksFrom, filmsFrom, isBook, titleForms } from '../src/domain/adapted.ts';
import { createWiki } from '../src/services/wikidata.ts';

const v = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
const dune = { b: 'Q190192', ru: 'Дюна', en: 'Dune', au: 'Фрэнк Герберт', aue: 'Frank Herbert' };

test('книга фильма: номера складываются, книга без названия не показывается', () => {
  const got = booksFrom([v({ ...dune, year: '1965' }), v({ ...dune, year: '1965', ol: 'OL893415W' }), v({ b: 'Q1', au: 'Кто-то' })]);
  assert.equal(got.length, 1);
  assert.deepEqual([got[0]!.ru, got[0]!.year, got[0]!.openlibrary], ['Дюна', 1965, 'OL893415W']);
  assert.equal(booksFrom([v({ ...dune, ol: 'OL1M' })])[0]!.openlibrary, null); // это номер издания, а не книги
});

test('одна ли книга: нужны и название, и автор на одном из языков, или номер', () => {
  const [w] = booksFrom([v({ ...dune, ol: 'OL893415W' })]);
  assert.ok(isBook(w!, { title: 'Дюна (сборник)', authors: ['Фрэнк Герберт'] }));
  assert.ok(isBook(w!, { title: 'Dune', authors: ['Frank Herbert'] }));
  assert.ok(isBook(w!, { title: 'Песчаная планета', authors: [], openlibrary: 'OL893415W' }));
  assert.ok(!isBook(w!, { title: 'Дюна', authors: ['Другой Автор'] }));
  assert.ok(!isBook(w!, { title: 'Дюна', authors: [] }));
});

test('фильмы по книге: чужие книги с тем же названием отсеиваем', () => {
  const rows = [v({ ...dune, tmdb: '438631' }), v({ ...dune, tmdb: '841' }), v({ ...dune, tmdb: '841', ol: 'OL2W' }), v({ b: 'Q9', ru: 'Дюна', au: 'Иван Песков', tmdb: '5' }), v({ ...dune, tmdb: 'x' })];
  assert.deepEqual(filmsFrom(rows, { title: 'Дюна', authors: ['Фрэнк Герберт'], openlibrary: null }), [438631, 841]);
});

test('название ищем и без подзаголовка, и через «е»', () => {
  assert.deepEqual(titleForms('Зелёная миля: роман'), ['Зелёная миля: роман', 'Зеленая миля: роман', 'Зелёная миля', 'Зеленая миля']);
});

test('запрос к Wikidata: кавычки в названии не ломают его, отказ виден', async () => {
  let body = '';
  const wiki = createWiki((async (_u: string, o: RequestInit) => ((body = new URLSearchParams(String(o.body)).get('query')!), Response.json({ results: { bindings: [] } }))) as unknown as typeof fetch);
  await wiki.filmsOf({ title: 'Книга "Я" \\ } UNION', authors: ['А'], openlibrary: 'OL1W' });
  assert.ok(body.includes('"Книга \\"Я\\" \\\\ } UNION"@ru') && body.includes('wdt:P648 "OL1W"'));
  await assert.rejects(createWiki((async () => new Response('', { status: 429 })) as unknown as typeof fetch).booksOf(1), /429/);
});
