import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookYear, type BookEntry } from '../src/domain/bookYear.ts';

const b = (workId: string, pages: number | null, rating: number | null = null, directors: string[] = ['А']): BookEntry => ({ workId, title: workId, poster: null, directors, pages, watchedOn: '2026-02-01', rating });

test('книги года: страницы, толстая и тонкая, авторы', () => {
  const r = bookYear([b('1', 100, 3), b('2', 500, 5, ['Б']), b('3', null, 4, ['Б']), b('1', 100, 4.5)], 10)!;
  assert.deepEqual(r.books.map((x) => x.id), ['2', '1', '3']); // перечитал: книга одна, оценка последняя
  assert.deepEqual([r.pages, r.noPages, r.thickest, r.thinnest, r.goal, r.average], [600, 1, '2', '1', 10, 4.5]);
  assert.deepEqual(r.authors, [{ name: 'Б', ids: ['2', '3'] }]);
});

test('книги года: пусто, одна книга и одинаковая толщина', () => {
  assert.equal(bookYear([]), null);
  assert.equal(bookYear([b('1', 100)])!.thickest, null); // самая толстая из одной ничего не значит
  assert.equal(bookYear([b('1', 100), b('2', 100, null, ['Б'])])!.thinnest, null);
  assert.equal(bookYear([b('1', 100, 5), b('1', 100, null)])!.average, 5); // перечитал без оценки: прошлая остаётся
});
