import { test } from 'node:test';
import assert from 'node:assert/strict';
import { langOf, shownText, textsOf } from '../src/services/titles.ts';

test('язык: из настроек, из Telegram, незнакомый', () => {
  assert.deepEqual(['uz-latn', 'uz', 'en-GB', 'de', undefined].map(langOf), ['uz', 'uz', 'en', 'ru', 'ru']);
});

test('переводы TMDB: узбекский есть не у всех, пустые английские строки берём из оригинала', () => {
  const t = textsOf({
    title: 'Чужой', original_title: 'Alien', overview: 'По-русски',
    translations: { translations: [{ iso_639_1: 'en', data: { title: '', overview: 'In English' } }, { iso_639_1: 'uz', data: { title: '', overview: '' } }] },
  });
  assert.deepEqual(t.map((x) => [x.lang, x.title]), [['ru', 'Чужой'], ['en', 'Alien']]);
  assert.deepEqual(shownText(t, 'en', 'Alien').overview, 'In English');
  // узбеку без перевода: русское название и русское описание, и видно, что оно русское
  assert.deepEqual(shownText(t, 'uz', 'Alien'), { title: 'Чужой', overview: 'По-русски', overviewLang: 'ru', byAi: false });
  const uz = textsOf({ title: 'Чужой', original_title: 'Alien', translations: { translations: [{ iso_639_1: 'uz', data: { title: 'Begona', overview: 'Oʻzbekcha' } }] } });
  assert.deepEqual([shownText(uz, 'uz', 'Alien').title, shownText(uz, 'uz', 'Alien').overviewLang, shownText(uz, 'ru', 'Alien').title], ['Begona', 'uz', 'Чужой']);
});
