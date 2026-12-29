import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fits, isOff, OFF } from '../src/screens/diaryFilter.ts';
import type { DiaryItem } from '../src/api/types.ts';

const e = (x: Partial<DiaryItem>) => ({ kind: 'film', rating: 4, liked: false, rewatch: false, hasReview: false, ...x }) as DiaryItem;

test('отбор дневника: пустой пропускает всё, условия складываются', () => {
  assert.ok(isOff(OFF) && fits(e({ rating: null }), OFF));
  assert.ok(fits(e({ rating: 4.5 }), { ...OFF, rating: '4.5' }) && !fits(e({}), { ...OFF, rating: '4.5' }));
  assert.ok(fits(e({ rating: null }), { ...OFF, rating: 'none' }) && !fits(e({}), { ...OFF, rating: 'none' }));
  assert.ok(!fits(e({ liked: true }), { ...OFF, liked: true, rewatch: true }) && fits(e({ liked: true, rewatch: true }), { ...OFF, liked: true, rewatch: true }));
  assert.ok(fits(e({ hasReview: true }), { ...OFF, review: true }) && !fits(e({}), { ...OFF, review: true }));
  // запись без вида — фильм: так лежат старые записи в очереди телефона
  assert.ok(fits(e({ kind: undefined }), { ...OFF, kind: 'film' }) && !fits(e({ kind: 'book' }), { ...OFF, kind: 'film' }));
});
