import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ahead, cinemaDay, cinemaNow, minutesOf, parseCity, parseFilm } from '../src/domain/cinema.ts';
import { HOT, hotKey } from '../src/domain/hotBooks.ts';
import { cityPage, filmHtml } from './afishaSite.ts';

test('афиша: фильмы и кинотеатры со страницы города', () => {
  assert.deepEqual(parseCity(cityPage(['11', '1030241226gp'], [5, 9])), { films: ['11', '1030241226gp'], places: [5, 9] });
  assert.deepEqual(parseCity('<html><title>Captcha</title></html>'), { films: [], places: [] });
});

test('афиша: сеансы только своего города, вместе с ценой, залом и языком', () => {
  const f = parseFilm('11', filmHtml(), [5, 9])!;
  assert.equal(f.title, 'Дюна: Часть третья');
  assert.equal(f.original, 'Dune: Part Three');
  assert.deepEqual([f.year, f.runtime, f.age], [2026, 140, '12+']);
  assert.deepEqual(f.genres, ['фантастика', 'боевик']);
  assert.deepEqual(f.places.map((p) => [p.name, p.sessions.map((s) => s.time)]), [['Riviera Cinema', ['12:00', '22:20', '00:30']], ['Compass & Co', ['17:55']]]);
  assert.deepEqual(f.places[0]!.sessions[1], { time: '22:20', price: 60000, hall: 'Зал №1', format: '2D', lang: null });
  assert.deepEqual([f.places[0]!.sessions[2]!.price, f.places[1]!.sessions[0]!.lang, f.places[1]!.sessions[0]!.format], [null, 'uz', '3D']);
});

test('афиша: чужая страница и пустое расписание', () => {
  assert.equal(parseFilm('1', '<p>Loading...</p>', [5]), null);
  assert.deepEqual(parseFilm('1', '<h1>Ёлки 13 (2026)</h1><p>Год производства:</p><p>2026</p>', [5])!.places, []);
  assert.equal(parseFilm('1', '<h1>1917</h1>', [5])!.title, '1917');
});

test('афиша: ночной сеанс относится к прошлому вечеру', () => {
  const at = (iso: string) => Date.parse(`${iso}+05:00`);
  assert.equal(cinemaDay(at('2026-12-30T00:20:00')), '2026-12-29');
  assert.equal(cinemaDay(at('2026-12-30T04:05:00')), '2026-12-30');
  assert.ok(minutesOf('00:30') > minutesOf('23:50'));
  const s = ['21:00', '00:30'].map((time) => ({ time, price: null, hall: null, format: null, lang: null }));
  assert.deepEqual(ahead(s, cinemaNow(at('2026-12-30T00:20:00'))).map((x) => x.time), ['00:30']);
});

test('рейтинги книг: места по порядку, у каждого списка источник', () => {
  for (const l of HOT) {
    assert.match(l.url, /^https:\/\//);
    assert.deepEqual(l.books.map((b) => b.place), l.books.map((_, i) => i + 1));
    assert.equal(new Set(l.books.map(hotKey)).size, l.books.length);
    assert.ok(l.books.every((b) => b.author));
  }
});
