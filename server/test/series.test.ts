import { test } from 'node:test';
import assert from 'node:assert/strict';
import { left, nextEpisode, statusAfter, statusNow, upcoming, type Episode } from '../src/domain/series.ts';
import { filmFacts, tvAsMovie } from '../src/domain/filmFacts.ts';
import { textsOf } from '../src/services/titles.ts';
import { createTmdb } from '../src/services/tmdb.ts';

const today = '2026-12-29';
const ep = (season: number, number: number, seen = false, airDate: string | null = '2020-01-01', runtime: number | null = 50): Episode => ({ id: `${season}:${number}`, season, number, airDate, runtime, seen });

test('следующая серия: после последней отмеченной, пропуск в середине не навязываем', () => {
  assert.equal(nextEpisode([ep(1, 2), ep(1, 1), ep(2, 1)], today)?.id, '1:1');
  assert.equal(nextEpisode([ep(1, 1, true), ep(1, 2), ep(1, 3, true), ep(2, 1)], today)?.id, '2:1');
  assert.equal(nextEpisode([ep(1, 1, true), ep(1, 2), ep(1, 3, true)], today)?.id, '1:2'); // впереди пусто: возвращаемся к пропуску
  assert.equal(nextEpisode([ep(1, 1, true), ep(1, 2, false, '2027-01-05'), ep(1, 3, false, null)], today), null);
});

test('чего ждём и сколько осталось: только вышедшее, длина неизвестной серии обычная', () => {
  const list = [ep(1, 1, true), ep(1, 2), ep(1, 3, false, today, null), ep(1, 4, false, '2027-01-12'), ep(1, 5, false, '2027-01-05')];
  assert.equal(upcoming(list, today)?.id, '1:5');
  assert.deepEqual(left(list, today, null), { episodes: 2, minutes: 100 });
  assert.deepEqual(left([ep(1, 1, false, today, null)], today, null), { episodes: 1, minutes: null });
});

test('статус ведут отметки', () => {
  const some = [ep(1, 1, true), ep(1, 2)];
  const all = [ep(1, 1, true), ep(1, 2, true)];
  assert.equal(statusAfter('want', some, false, today), 'in_progress');
  assert.equal(statusAfter('paused', some, true, today), 'in_progress');
  assert.equal(statusAfter('in_progress', all, false, today), 'waiting');
  assert.equal(statusAfter('in_progress', all, true, today), 'done');
  assert.equal(statusAfter('in_progress', [...all, ep(1, 3, false, '2027-01-05')], true, today), 'waiting');
  assert.equal(statusAfter('in_progress', [ep(1, 1)], false, today), null);
  assert.equal(statusNow('waiting', some, today), 'in_progress'); // вышла новая
  assert.equal(statusNow('dropped', some, today), 'dropped');
});

test('ответ TMDB о сериале: названия, создатели, похожие', () => {
  const m = {
    name: 'Чернобыль', original_name: 'Chernobyl', first_air_date: '2019-05-06', created_by: [{ id: 5, name: 'Крэйг Мэйзин' }],
    networks: [{ name: 'HBO' }], alternative_titles: { results: [{ title: 'Чорнобиль' }] },
    recommendations: { results: [{ id: 9, name: 'Настоящий детектив', first_air_date: '2014-01-12', poster_path: '/t.jpg' }] },
    translations: { translations: [{ iso_639_1: 'en', data: { name: 'Chernobyl', overview: 'In 1986…' } }] },
  };
  const f = filmFacts(tvAsMovie(m), 'ru');
  assert.deepEqual(f.crew, [{ job: 'creator', people: [{ id: 5, name: 'Крэйг Мэйзин' }] }]);
  assert.deepEqual([f.studios, f.titles, f.similar[0]?.title, f.similar[0]?.year], [['HBO'], ['Чорнобиль'], 'Настоящий детектив', 2014]);
  assert.deepEqual(textsOf(m).map((t) => [t.lang, t.title]), [['ru', 'Чернобыль'], ['en', 'Chernobyl']]);
});

test('сезоны приходят пачками по двадцать', async () => {
  const asked: string[] = [];
  const tmdb = createTmdb('t', (async (u: URL) => {
    const parts = u.searchParams.get('append_to_response')!.split(',');
    asked.push(String(parts.length));
    return new Response(JSON.stringify(Object.fromEntries(parts.map((p) => [p, { season_number: Number(p.slice(7)), episodes: [] }]))));
  }) as unknown as typeof fetch);
  const r = await tmdb.seasons(1, Array.from({ length: 25 }, (_, i) => i + 1));
  assert.deepEqual([asked, r.length, r[24]?.season_number], [['20', '5'], 25, 25]);
});
