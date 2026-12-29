import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MyBook } from '../src/api/types.ts';
import { pickBooks, statsOf, yearsOf, type Sort } from '../src/shelf/stats.ts';
import { begun, clock, elapsed, minutesOf, read } from '../src/shelf/timer.ts';
import { barOf, barsOf, byYear, inkOn, LANES, piles } from '../src/shelf/spine.ts';

const book = (id: string, x: Partial<MyBook> = {}): MyBook => ({ id, title: id, year: null, poster: null, directors: null, status: 'done', page: 0, pages: 300, rating: null, liked: false, dones: [], began: null, ...x });
const ids = (l: { id: string }[]) => l.map((b) => b.id).join('');

test('год: порядок по дням, перечитанная в каждом году, без даты отдельно', () => {
  const y = byYear([book('b', { dones: ['2025-01-01', '2026-03-01', '2026-05-01'] }), book('a', { dones: ['2026-04-01'] }), book('c'), book('d', { status: 'want' })]);
  assert.deepEqual([...y].map(([k, l]) => [k, ids(l)]), [['', 'c'], ['2025', 'b'], ['2026', 'ab']]);
});

test('стопки: одна, две, три, ни одна книга не теряется и стопка не выше экрана', () => {
  for (const [n, cols] of [[1, 1], [10, 1], [11, 2], [60, 2], [61, 3], [400, 3]] as const) {
    const p = piles(Array.from({ length: n }, () => ({ pages: 900 })));
    assert.equal(p.length, cols);
    assert.equal(p.flat().length, n);
    assert.ok(Math.max(...p.map((c) => c.reduce((s, x) => s + x.h, 0))) < 720, String(n));
  }
});

test('полосы: через границу месяца, не раньше начала, по разным дорожкам', () => {
  const all = [
    book('a', { began: '2026-11-28', dones: ['2026-12-03'] }),
    book('b', { began: '2026-12-02', status: 'in_progress' }),
    book('c', { began: '2026-12-04', dones: ['2026-12-05'] }),
    book('d', { began: '2026-12-09', dones: ['2026-12-01'] }), // отметил страницы уже после
    book('e', { began: '2026-10-01', dones: ['2026-10-05'] }),
  ];
  assert.deepEqual(barsOf(all, '2026-12', '2026-12-10').map((x) => [x.b.id, x.to, x.lane]), [['a', '2026-12-03', 0], ['b', '2026-12-10', 1], ['c', '2026-12-05', 0]]);
  assert.equal(barsOf(Array.from({ length: 9 }, (_, i) => book(String(i), { began: '2026-12-01', status: 'in_progress' })), '2026-12', '2026-12-10').length, LANES);
});

test('название на корешке читается на любом цвете', () => {
  const l = (h: string) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  for (let i = 0; i < 4096; i++) {
    const c = [...i.toString(16).padStart(3, '0')].map((x) => x + x).join('');
    const [a, b] = [l(c), l(inkOn(c))].sort((x, y) => y - x) as [number, number];
    assert.ok((a + 0.05) / (b + 0.05) >= 4.5, c);
  }
  assert.equal(barOf({ title: 'x', spine: ['ffffff', 'c8102e'] }), 'c8102e');
});

const tome = (id: string, p: Partial<MyBook> = {}): MyBook => ({ id, title: id, year: null, poster: null, directors: null, status: 'done', page: 0, pages: null, rating: null, liked: false, ...p });

test('статистика: перечитанная в году одна, без даты только за всё время', () => {
  const all = [
    tome('а', { dones: ['2025-03-01', '2026-02-02', '2026-05-05'], began: '2026-05-01', pages: 100, rating: 4.5, directors: ['Чехов'], felt: ['sad', 'slow'] }),
    tome('б', { dones: ['2026-05-10'], began: '2026-05-10', pages: 400, rating: 5, directors: ['Чехов'], felt: ['sad'] }),
    tome('в', { dones: ['2026-12-31'], began: '2026-12-22' }),
    tome('г', { directors: ['Гоголь'] }),
    tome('д', { status: 'want', pages: 900 }),
  ];
  const y = statsOf(all, '2026');
  assert.deepEqual([y.books, y.pages, y.unknown, y.bars.map((b) => b.n), y.days], [3, 500, 1, [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 1], 5]);
  assert.deepEqual([y.felt, y.sizes, y.authors, y.ratings], [[['sad', 2], ['slow', 1]], [1, 0, 1, 0], [['Чехов', 2]], [0, 0, 0, 0, 0, 0, 0, 0, 1, 1]]);
  const e = statsOf(all, '');
  assert.deepEqual([e.books, e.bars], [4, [{ key: '2025', n: 1 }, { key: '2026', n: 3 }]]);
  assert.deepEqual([statsOf([], '').books, statsOf([], '').bars, statsOf([tome('г')], '').bars], [0, [], []]);
  assert.deepEqual(yearsOf(all), ['2026', '2025']);
});

test('библиотека: поиск по имени и названию, порядок, книги без данных в конце', () => {
  const all = [tome('Ёлка', { directors: ['Антон Чехов'], pages: 300, felt: ['sad'] }), tome('Азбука', { pages: 50, rating: 3 }), tome("O'tkan kunlar", { directors: ['Abdulla Qodiriy'], rating: 5 })];
  const ids = (...a: [string, string, Sort]) => pickBooks(all, ...a).map((b) => b.id[0]).join('');
  assert.deepEqual([ids('', '', 'new'), ids('елка чех', '', 'new'), ids('oʻtkan', '', 'new'), ids('', 'sad', 'new'), ids('нет', '', 'new')], ['ЁАO', 'Ё', 'O', 'Ё', '']);
  assert.deepEqual([ids('', '', 'title').startsWith('АЁ') || ids('', '', 'title').endsWith('АЁ'), ids('', '', 'author').at(-1), ids('', '', 'rating'), ids('', '', 'pages')], [true, 'А', 'OАЁ', 'АЁO']);
});

test('секундомер: пауза копит, вторая книга останавливает первую, мусор в памяти не роняет', () => {
  let r = begun({}, 'а', 1000);
  r = begun(r, 'б', 61_000);
  assert.deepEqual(r, { а: { from: null, was: 60_000 }, б: { from: 61_000, was: 0 } });
  r = begun(r, 'а', 100_000);
  assert.equal(elapsed(r['а']!, 130_000), 90_000);
  assert.equal(elapsed({ from: 5000, was: 0 }, 1000), 0); // часы перевели назад
  assert.deepEqual([minutesOf(0), minutesOf(90_000), minutesOf(1e9)], [1, 2, 720]);
  assert.deepEqual([clock(65_000), clock(3_725_000)], ['1:05', '1:02:05']);
  assert.deepEqual([read('{'), read(null), read('null'), read('{"а":{"from":"x","was":1},"б":{"from":null,"was":5}}')], [{}, {}, {}, { б: { from: null, was: 5 } }]);
});
