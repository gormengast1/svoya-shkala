import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digestMonth, politeHour } from '../src/domain/reminders.ts';
import { BOT_TEXTS as T } from '../src/bot/texts.ts';

const at = (iso: string) => Date.parse(iso);

test('напоминания: час и месяц по Ташкенту', () => {
  assert.equal(politeHour(at('2026-12-31T13:05:00Z')), true); // 18:05
  assert.equal(politeHour(at('2026-12-31T23:10:00Z')), false); // 04:10
  assert.equal(digestMonth(at('2026-12-31T18:59:00Z')), null); // ещё 31-е
  assert.equal(digestMonth(at('2027-01-01T13:00:00Z')), '2026-12');
  assert.equal(digestMonth(at('2027-03-03T13:00:00Z')), '2027-02');
  assert.equal(digestMonth(at('2027-03-04T13:00:00Z')), null);
});

test('напоминания: текст сводки', () => {
  assert.equal(T.digest.ru(11, { films: 4, books: 1, pages: 120 }, 2026), 'В декабре у тебя 4 фильма, 1 книга и 120 страниц. Итоги 2026 года собраны, посмотри');
  assert.equal(T.digest.ru(1, { films: 0, books: 0, pages: 21 }, null), 'В феврале у тебя 21 страница');
  assert.equal(T.digest.en(1, { films: 1, books: 2, pages: 0 }, null), 'Your February: 1 film and 2 books');
});
