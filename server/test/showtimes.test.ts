import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromKinoplanPlaybill } from '../src/domain/showtimes.ts';

const json = JSON.parse(readFileSync(new URL('./fixtures/kinoplan-playbill.json', import.meta.url), 'utf8'));

test('Киноплан → общий формат: сеансы по времени, битые пропущены', () => {
  const s = fromKinoplanPlaybill(json, 'Magic Cinema', 'https://cinema.magiccity.uz');
  assert.deepEqual(s.map((x) => [x.startsAt.slice(11, 16), x.title, x.hall]), [
    ['10:20', 'Мазерати', 'Зал №2 - Премьер'],
    ['11:00', 'Знакомство с Факерами: Новая глава', 'Зал №1 VIP'],
    ['12:15', 'Знакомство с Факерами: Новая глава', 'Зал №2 - Премьер'],
  ]);
});

test('цена «от», формат, места, ссылка на покупку только при онлайн-продаже', () => {
  const s = fromKinoplanPlaybill(json, 'Magic Cinema', 'https://cinema.magiccity.uz');
  const f = s.find((x) => x.sourceId === 'a2')!;
  assert.equal(f.priceFrom, 60000);
  assert.equal(f.format, '2D');
  assert.equal(f.freeSeats, 101);
  assert.match(f.buyUrl!, /seance=a2/);
  const m = s.find((x) => x.sourceId === 'b1')!;
  assert.equal(m.priceFrom, 50000);
  assert.equal(m.buyUrl, 'https://cinema.magiccity.uz');
  assert.equal(m.ageRating, '18+');
});

test('пустой или чужой ответ — пустой список', () => {
  assert.deepEqual(fromKinoplanPlaybill(null, 'X'), []);
  assert.deepEqual(fromKinoplanPlaybill({ data: [] }, 'X'), []);
});
