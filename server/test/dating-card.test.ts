import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCard, chatOpener, pickVibe, type CardSource } from '../src/domain/datingCard.ts';

const w = (i: number) => ({ workId: `w${i}`, title: `Фильм ${i}`, year: 2000 + i, posterPath: null });

const base = (over: Partial<CardSource> = {}): CardSource => ({
  userId: 'u1',
  phrase: 'ищу, с кем помолчать после трёхчасового фильма',
  about: 'Медленное кино, ночные сеансы и тишина после.',
  birthYear: 2006,
  hideAge: false,
  district: 'Чиланзар',
  hideDistrict: false,
  lookingFor: ['relationship'],
  favorites: [w(1), w(2), w(3), w(4)],
  topRated: [],
  films: 100,
  reviews: 12,
  ratings: Array.from({ length: 40 }, (_, i) => (i % 4) + 1.5), // 1,5 2,5 3,5 4,5
  rewatches: 2,
  entries: 110,
  rareWatched: 10,
  recent: { title: 'Исцеление', rating: 4, rewatch: false },
  match: { score: 0.934, reasons: [{ kind: 'both-loved', workIds: ['w7', 'w9'] }] },
  wantCount: 47,
  ...over,
});

test('карточка: возраст, средняя, совпадение в процентах', () => {
  const c = buildCard(base(), new Date('2026-12-03T12:00:00Z'));
  assert.equal(c.age, 20);
  assert.equal(c.stats.mean, 3);
  assert.equal(c.compatibility, 93);
  assert.equal(c.favorites.length, 4);
  assert.equal(c.wantCount, 47);
  assert.equal(c.about, 'Медленное кино, ночные сеансы и тишина после.');
});

test('карточка: скрытые возраст и район не уходят клиенту', () => {
  const c = buildCard(base({ hideAge: true, hideDistrict: true }), new Date('2026-12-03T12:00:00Z'));
  assert.equal(c.age, null);
  assert.equal(c.district, null);
});

test('карточка: нет любимых — берём лучшие оценки, не больше четырёх', () => {
  const c = buildCard(base({ favorites: [], topRated: [w(5), w(6), w(7), w(8), w(9)] }), new Date());
  assert.deepEqual(c.favorites.map((f) => f.workId), ['w5', 'w6', 'w7', 'w8']);
});

test('карточка: имени и фото в ней нет', () => {
  const c = buildCard(base(), new Date()) as unknown as Record<string, unknown>;
  assert.ok(!('name' in c));
  assert.ok(!('photoUrl' in c));
});

test('метрика: самая яркая черта', () => {
  const strict = pickVibe({ ratings: Array.from({ length: 40 }, (_, i) => (i < 20 ? 1 : 3)), rewatches: 0, entries: 40, rareWatched: 0, films: 40 });
  assert.deepEqual(strict, { kind: 'strict', percent: 50 });
  const arthouse = pickVibe({ ratings: Array(40).fill(3.5), rewatches: 0, entries: 40, rareWatched: 30, films: 40 });
  assert.deepEqual(arthouse, { kind: 'arthouse', percent: 75 });
});

test('метрика: ничего яркого или мало оценок — не показываем', () => {
  assert.equal(pickVibe({ ratings: Array(40).fill(3.5), rewatches: 1, entries: 40, rareWatched: 2, films: 40 }), null);
  assert.equal(pickVibe({ ratings: Array(10).fill(1), rewatches: 0, entries: 10, rareWatched: 0, films: 10 }), null);
});

test('чат: первая строка — самый редкий общий фильм на пятёрку', () => {
  assert.deepEqual(chatOpener([{ kind: 'both-loved', workIds: ['rare', 'popular'] }]), { kind: 'both-loved', workId: 'rare' });
  assert.deepEqual(chatOpener([]), { kind: 'none' });
  assert.deepEqual(chatOpener([{ kind: 'same-event', count: 2 }]), { kind: 'same-event', count: 2 });
});
