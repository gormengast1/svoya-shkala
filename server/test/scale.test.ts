import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countsFrom,
  percentile,
  percentileLabel,
  ratingAtPercentile,
  scaleState,
  addRating,
  mean,
} from '../src/domain/scale.ts';
import { predict, predictionLabel } from '../src/domain/prediction.ts';

test('шкала не готова до 10 оценок и 4 разных значений', () => {
  assert.deepEqual(scaleState(countsFrom([4, 4, 4])), { ready: false, total: 3, ratingsLeft: 7, distinctLeft: 3 });
  const same = countsFrom(new Array(12).fill(3));
  assert.equal(scaleState(same).ready, false);
  assert.equal(scaleState(countsFrom([1, 2, 3, 4, 5, 3, 3, 4, 4, 2])).ready, true);
});

test('перцентиль: доля ниже + половина равных', () => {
  const c = countsFrom([1, 2, 3, 3, 4, 4, 4, 4.5, 5, 5]);
  assert.equal(percentile(c, 1), 0.05);
  assert.equal(percentile(c, 4.5), 0.75);
  assert.equal(percentileLabel(percentile(c, 4.5)), 'выше 75% твоих');
});

test('обратный перевод перцентиля в оценку', () => {
  const c = countsFrom([1, 2, 3, 3, 4, 4, 4, 4.5, 5, 5]);
  assert.equal(ratingAtPercentile(c, 0.9), 5);
  assert.equal(ratingAtPercentile(c, 0.5), 4);
});

test('неверная оценка отклоняется', () => {
  assert.throws(() => countsFrom([4.3]));
  assert.throws(() => countsFrom([0]));
});

test('добавление и средняя', () => {
  const c = addRating(countsFrom([4]), 5);
  assert.equal(mean(c), 4.5);
  assert.equal(mean(addRating(c, 5, -1)), 4);
});

test('прогноз: нужен минимум 3 похожих человека', () => {
  const mine = countsFrom([1, 2, 3, 3, 4, 4, 4, 4.5, 5, 5]);
  assert.equal(predict(mine, [{ similarity: 0.9, percentile: 0.9 }]), null);
  const p = predict(mine, [
    { similarity: 0.9, percentile: 0.92 },
    { similarity: 0.8, percentile: 0.88 },
    { similarity: 0.7, percentile: 0.95 },
    { similarity: 0.2, percentile: 0.1 }, // не похож — не учитываем
  ]);
  assert.ok(p);
  assert.equal(p.basedOn, 3);
  assert.equal(predictionLabel(p), '5');
});
