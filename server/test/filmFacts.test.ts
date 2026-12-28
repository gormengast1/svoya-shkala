import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filmFacts, personFacts } from '../src/domain/filmFacts.ts';

test('карточка: пустой ответ TMDB не роняет разбор', () => {
  const f = filmFacts({ id: 1, title: 'А' }, 'ru');
  assert.deepEqual([f.trailer, f.cast, f.crew, f.watch, f.collection, f.releases], [null, [], [], null, null, []]);
  assert.deepEqual(personFacts({ name: 'Б' }).jobs, []);
  assert.doesNotThrow(() => filmFacts({ credits: null, videos: { results: null }, 'watch/providers': {} }, 'ru'));
});

test('карточка: трейлер на своём языке, команда по ролям, премьера в прокате, сервисы дома', () => {
  const f = filmFacts({
    id: 1, title: 'Сталкер', original_title: 'Сталкер', production_countries: [{ iso_3166_1: 'SU' }],
    videos: { results: [
      { site: 'YouTube', key: 'english1', type: 'Trailer', iso_639_1: 'en', official: true }, { site: 'YouTube', key: 'russian1', type: 'Trailer', iso_639_1: 'ru' },
      { site: 'YouTube', key: 'teaser12', type: 'Teaser', iso_639_1: 'ru', official: true }, { site: 'Vimeo', key: 'vimeo123', type: 'Trailer', iso_639_1: 'ru' }] },
    credits: { crew: [{ id: 2, name: 'Стругацкий', job: 'Novel' }, { id: 2, name: 'Стругацкий', job: 'Screenplay' }, { id: 1, name: 'Тарковский', job: 'Director' }, { id: 9, name: 'Х', job: 'Catering' }] },
    release_dates: { results: [
      { iso_3166_1: 'US', release_dates: [{ release_date: '1982-10-20T00:00:00.000Z', type: 3, certification: 'NR' }, { release_date: '1980-05-01T00:00:00.000Z', type: 1, certification: '' }] },
      { iso_3166_1: 'BR', release_dates: [{ release_date: '1981-01-01T00:00:00.000Z', type: 3 }] }] },
    'watch/providers': { results: { US: { link: 'https://www.themoviedb.org/movie/1/watch', flatrate: [{ provider_name: 'Max', logo_path: '/m.jpg' }], buy: [{ provider_name: 'Max' }] }, KZ: { link: 'https://www.themoviedb.org/movie/1/watch?locale=KZ', rent: [{ provider_name: 'Apple TV' }] } } },
    alternative_titles: { titles: [{ title: 'Сталкер' }, { title: 'Stalker' }, { title: 'Stalker' }] },
  }, 'ru');
  assert.equal(f.trailer, 'russian1');
  assert.deepEqual(f.crew, [{ job: 'director', people: [{ id: 1, name: 'Тарковский' }] }, { job: 'writer', people: [{ id: 2, name: 'Стругацкий' }] }]);
  assert.deepEqual(f.releases, [{ country: 'US', date: '1982-10-20', age: 'NR' }]);
  assert.deepEqual([f.watch!.country, f.watch!.on], ['KZ', [{ name: 'Apple TV', logo: null, how: ['rent'] }]]);
  assert.deepEqual(f.titles, ['Stalker']);
});

test('страница человека: главное занятие первым, фильм в роли один раз', () => {
  const p = personFacts({
    name: 'Р', known_for_department: 'Directing',
    movie_credits: { cast: [{ id: 1, title: 'А' }, { id: 2, title: 'Б' }, { id: 3, title: 'В' }], crew: [{ id: 4, title: 'Г', job: 'Director', release_date: '1990-01-01' }, { id: 5, title: 'Д', job: 'Director', release_date: '2001-01-01' }, { id: 4, title: 'Г', job: 'Co-Director' }] },
  });
  assert.deepEqual(p.jobs.map((j) => [j.job, j.films.map((f) => f.tmdbId)]), [['director', [5, 4]], ['cast', [1, 2, 3]]]);
});
