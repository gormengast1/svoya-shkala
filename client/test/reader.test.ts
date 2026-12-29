import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitSize, readPrefs, USUAL } from '../src/reader/look.ts';

test('настройки чтения: незнакомое и испорченное не ломают книгу', () => {
  assert.deepEqual(readPrefs(null), USUAL);
  assert.deepEqual(readPrefs('{'), USUAL);
  assert.deepEqual(readPrefs('null'), USUAL);
  assert.deepEqual(readPrefs('{"size":900,"paper":"red","font":"inter","lines":"toString"}'), { ...USUAL, size: 32, font: 'inter' });
  assert.equal(readPrefs('{"size":"20"}').size, USUAL.size);
});

test('размер текста держится в границах 14–32', () => {
  assert.equal(fitSize(12), 14);
  assert.equal(fitSize(34), 32);
  assert.equal(fitSize(20), 20);
});
