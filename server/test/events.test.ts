import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupKey, parsePost, priceOf, resolveYear } from '../src/domain/eventText.ts';
import {
  afterShowOpen, canTransition, checkinOpen, hallScale, hallSplit, homeAddressVisible, mergeAi,
  publishTarget, readingPace, seriesDates, spareTicketAudience,
} from '../src/domain/eventLifecycle.ts';
import { evaluate } from './eval-events.ts';

const posted = new Date('2026-12-05T12:00:00Z');

test('разбор: отложенная выборка — 90%+ сеансов и полей', () => {
  const r = evaluate('holdout');
  assert.ok(r.recall >= 0.9, `полнота ${r.recall}`);
  assert.ok(r.precision >= 0.9, `точность ${r.precision}`);
  assert.ok(r.fields >= 0.9, `поля ${r.fields}`);
});

test('год: январь после декабрьского поста — следующий год, недавнее прошлое — этот', () => {
  assert.equal(resolveYear(1, 10, posted), '2027-01-10');
  assert.equal(resolveYear(11, 20, posted), '2026-11-20');
  assert.equal(resolveYear(10, 1, posted), '2027-10-01');
});

test('разбор не путает рейтинг, цену и телефон с датой и временем', () => {
  const r = parsePost('Средняя 4.2, «2046» 22 декабря в 19:00. Бронь: (+998) 90−093−4646. 60 000 сум', posted);
  assert.deepEqual(r.sessions.map((s) => [s.date, s.time, s.title]), [['2026-12-22', '19:00', '2046']]);
  assert.equal(r.price, 60000);
  assert.equal(r.registration, 'phone');
});

test('цена: «40к», «80,000 UZS», без валюты и подсказки — не цена', () => {
  assert.equal(priceOf('💸 40к'), 40000);
  assert.equal(priceOf('Tickets 80,000 UZS'), 80000);
  assert.equal(priceOf('показ 2046 года, зал 120 мест'), null);
});

test('вид события и язык показа', () => {
  assert.equal(parsePost('Книжный клуб: обсуждаем «Онегина» 10 января в 17:00', posted).kind, 'book');
  assert.equal(parsePost('Разговор о «Бледном огне» 4 января в 17:00', posted).kind, 'talk');
  assert.deepEqual(parsePost('«Мухлис» 26 декабря, 15:00, на языке оригинала с субтитрами', posted).langs, ['original', 'subtitles']);
});

test('склейка повторов: разное написание — один ключ, другой час — другой', () => {
  const t = new Date('2026-12-13T14:00:00Z');
  assert.equal(dedupKey('Ilhom', t, '«Зеркало» (1974)'), dedupKey(' ilhom ', new Date(t.getTime() + 5 * 60_000), 'зеркало'));
  assert.notEqual(dedupKey('Ilhom', t, 'Зеркало'), dedupKey('Ilhom', new Date(t.getTime() + 3600_000), 'Зеркало'));
});

test('публикация: пользователь — на проверку, организатор — сразу, домашний — сразу', () => {
  assert.equal(publishTarget('user', 'public'), 'review');
  assert.equal(publishTarget('organizer', 'public'), 'published');
  assert.equal(publishTarget('user', 'invite'), 'published');
});

test('переходы: одобряет только админ, отменённое не воскрешается, чужое не трогаем', () => {
  assert.equal(canTransition('review', 'published', { role: 'organizer', owner: true }), false);
  assert.equal(canTransition('review', 'published', { role: 'admin', owner: false }), true);
  assert.equal(canTransition('cancelled', 'published', { role: 'admin', owner: false }), false);
  assert.equal(canTransition('published', 'cancelled', { role: 'organizer', owner: false }), false);
  assert.equal(canTransition('published', 'published', { role: 'user', owner: true }), true); // перенос
  assert.equal(canTransition('draft', 'published', { role: 'user', owner: true }), false);
});

test('домашний показ: адрес за 3 часа и только подтверждённым', () => {
  const start = new Date('2026-12-20T15:00:00Z');
  assert.equal(homeAddressVisible(new Date('2026-12-20T11:00:00Z'), start, { host: false, confirmed: true }), false);
  assert.equal(homeAddressVisible(new Date('2026-12-20T12:00:00Z'), start, { host: false, confirmed: true }), true);
  assert.equal(homeAddressVisible(new Date('2026-12-20T14:00:00Z'), start, { host: false, confirmed: false }), false);
  assert.equal(homeAddressVisible(new Date('2026-12-01T00:00:00Z'), start, { host: true, confirmed: false }), true);
});

test('«был» и «после показа»: окна по времени', () => {
  const s = new Date('2026-12-13T14:00:00Z');
  assert.equal(checkinOpen(new Date('2026-12-13T13:20:00Z'), s), false);
  assert.equal(checkinOpen(new Date('2026-12-13T13:40:00Z'), s), true);
  assert.equal(checkinOpen(new Date('2026-12-13T17:40:00Z'), s), false);
  assert.equal(afterShowOpen(new Date('2026-12-13T16:00:00Z'), s), false);
  assert.equal(afterShowOpen(new Date('2026-12-13T17:00:00Z'), s), true);
});

test('шкала зала и «зал разделился»', () => {
  assert.equal(hallScale([4, 5], 3.5), null);
  assert.deepEqual(hallScale([4, 4.5, 5], 3.6), { mean: 4.5, delta: 0.9, n: 3 });
  assert.equal(hallSplit([1, 1.5, 5, 5, 3]), true);
  assert.equal(hallSplit([3, 3.5, 4, 4]), false);
});

test('«успеваю к встрече», серия, «лишний билет»', () => {
  assert.deepEqual(readingPace(120, new Date('2026-12-08T10:00:00Z'), new Date('2026-12-13T11:00:00Z')), { perDay: 20, days: 6 });
  assert.deepEqual(seriesDates('2026-12-31', '19:30', 2), ['2026-12-31T19:30', '2027-01-07T19:30']);
  const aud = spareTicketAudience([
    { id: 'a', wants: true, score: 0.4, going: false, blocked: false },
    { id: 'b', wants: true, score: 0.9, going: false, blocked: false },
    { id: 'c', wants: false, score: 0.99, going: false, blocked: false },
    { id: 'd', wants: true, score: 0.95, going: true, blocked: false },
    { id: 'e', wants: true, score: 0.97, going: false, blocked: true },
  ]);
  assert.deepEqual(aud.map((x) => x.id), ['b', 'a']);
});

test('ИИ поверх правил: дату не переписывает, новое — с пометками', () => {
  const rules = parsePost('22 декабря в 19:00 — «Чунгкингский экспресс»', posted);
  const m = mergeAi(rules, {
    place: 'Ilhom',
    sessions: [
      { date: '2026-12-22', time: '19:00', title: 'Чунгкингский экспресс' },
      { date: '2026-12-23', time: '19:00', title: 'Любовное настроение' },
    ],
  });
  assert.equal(m.sessions[0]!.check.length, 0);
  assert.deepEqual(m.sessions[1]!.check, ['date', 'time', 'title']);
  const m2 = mergeAi(rules, { sessions: [{ date: '2026-12-22', time: '20:00', title: 'Чунгкингский экспресс' }] });
  assert.equal(m2.sessions[0]!.time, '19:00');
  assert.deepEqual(m2.sessions[0]!.check, ['time']);
});
