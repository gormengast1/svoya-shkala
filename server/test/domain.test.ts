import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeMatch, rarityWeight, type RatedWork } from '../src/domain/match.ts';
import { deadlinePlan, deadlineText, medianPace, yearForecast } from '../src/domain/pace.ts';
import { canSee, DEFAULT_PRIVACY, datingVisible, eventAttendeesView } from '../src/domain/privacy.ts';

const works = (n: number, f: (i: number) => [number, number]): RatedWork[] =>
  Array.from({ length: n }, (_, i) => {
    const [rating, percentile] = f(i);
    return { workId: `w${i}`, rating, percentile };
  });

test('совпадение: одинаковые вкусы выше разных', () => {
  const a = works(40, (i) => [i % 2 ? 5 : 2, i % 2 ? 0.9 : 0.2]);
  const same = works(40, (i) => [i % 2 ? 5 : 2, i % 2 ? 0.88 : 0.22]);
  const opposite = works(40, (i) => [i % 2 ? 2 : 5, i % 2 ? 0.2 : 0.9]);
  const m1 = computeMatch({ a, b: same, ratersCount: () => 100 });
  const m2 = computeMatch({ a, b: opposite, ratersCount: () => 100 });
  assert.ok(m1 && m2);
  assert.ok(m1.score > 0.85, `score ${m1.score}`);
  assert.ok(m2.score < 0.35, `score ${m2.score}`);
  assert.equal(m1.reasons[0]?.kind, 'both-loved');
  assert.equal(m1.biggestDisagreement, null);
  assert.ok(m2.biggestDisagreement);
});

test('совпадение: меньше 30 оценок — нет', () => {
  assert.equal(computeMatch({ a: works(10, () => [4, 0.5]), b: works(40, () => [4, 0.5]), ratersCount: () => 1 }), null);
});

test('редкий фильм весит больше популярного', () => {
  assert.ok(rarityWeight(3) > rarityWeight(10_000));
});

test('темп: медиана по дням чтения, меньше 3 дней — нет темпа', () => {
  const today = new Date('2026-12-01T12:00:00Z');
  const d = (s: string, amount: number) => ({ date: new Date(s), amount });
  assert.equal(medianPace([d('2026-11-30', 20)], today), null);
  assert.equal(medianPace([d('2026-11-25', 10), d('2026-11-28', 15), d('2026-11-28', 5), d('2026-11-30', 30)], today), 20);
});

test('успеешь к сроку: тексты без вины', () => {
  const today = new Date('2026-11-29T00:00:00Z');
  const dl = new Date('2026-12-07T00:00:00Z');
  assert.equal(deadlineText(deadlinePlan(132, today, dl, null)), 'Нужно 17 стр. в день');
  assert.equal(deadlineText(deadlinePlan(132, today, dl, 20)), 'Успеваешь в своём темпе');
  assert.equal(deadlineText(deadlinePlan(176, today, dl, 15)), 'Нужно 22 стр. в день, обычно ты читаешь 15');
  assert.equal(deadlineText(deadlinePlan(10, dl, today, 15)), null);
});

test('прогноз года: до марта и 20 записей молчит', () => {
  assert.equal(yearForecast([new Date('2026-01-10')], new Date('2026-02-01')), null);
  const dates = Array.from({ length: 108 }, (_, i) => new Date(Date.UTC(2026, 0, 1) + i * 3 * 86_400_000));
  const f = yearForecast(dates, new Date('2026-12-01T00:00:00Z'));
  assert.ok(f && f.low >= 108 && f.high > f.low);
});

test('приватность: блок закрывает всё, «подписчикам» — только подписчикам', () => {
  const base = { viewerId: 'v', ownerId: 'o', viewerFollowsOwner: false, blocked: false };
  assert.equal(canSee(base, DEFAULT_PRIVACY, 'diary'), true);
  assert.equal(canSee({ ...base, blocked: true }, DEFAULT_PRIVACY, 'diary'), false);
  assert.equal(canSee(base, DEFAULT_PRIVACY, 'going'), false);
  assert.equal(canSee({ ...base, viewerFollowsOwner: true }, DEFAULT_PRIVACY, 'going'), true);
  assert.equal(canSee({ ...base, viewerId: null }, DEFAULT_PRIVACY, 'going'), false);
  assert.equal(canSee({ ...base, viewerId: 'o' }, { ...DEFAULT_PRIVACY, diary: 'me' }, 'diary'), true);
});

test('знакомства: имя после взаимности, фото только когда человек сам открыл', () => {
  const hidden = { age: false, district: true };
  assert.deepEqual(datingVisible('card', hidden), { name: false, photo: false, age: true, district: false });
  assert.equal(datingVisible('mutual', hidden).photo, false);
  assert.equal(datingVisible('photo-shared', hidden).photo, true);
  assert.equal(eventAttendeesView(false), 'count-only');
});
