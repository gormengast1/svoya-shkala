import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { htmlToText, looksLikeAnnounce, newPosts, normalizeChannel, parseChannelPage } from '../src/domain/telegramPreview.ts';
import { parsePost } from '../src/domain/eventText.ts';

const html = readFileSync(new URL('./fixtures/tme-channel.html', import.meta.url), 'utf8');
const now = new Date('2026-12-05T12:00:00Z');

test('лента канала: только свои посты с текстом, по порядку', () => {
  const posts = parseChannelPage(html, 'ilhom_theatre');
  assert.deepEqual(posts.map((p) => p.id), [410, 432, 433]); // 431 — фото без подписи, 77 — чужой канал
  assert.equal(posts[1]!.url, 'https://t.me/ilhom_theatre/432');
  assert.equal(posts[1]!.at.toISOString(), '2026-12-04T07:30:00.000Z');
});

test('текст поста: переносы, сущности, без тегов', () => {
  const t = parseChannelPage(html, 'ilhom_theatre')[1]!.text;
  assert.match(t, /^🎬 IlhomCinemaClub · декабрь\n\nХамагути в Ilhom:\n• 18 декабря/);
  assert.match(t, /45 000 сум/);
  assert.equal(htmlToText('a &amp; b&#39;s &lt;x&gt;'), "a & b's <x>");
});

test('новые посты: после последнего прочитанного и не старше 14 дней', () => {
  const posts = parseChannelPage(html, 'ilhom_theatre');
  assert.deepEqual(newPosts(posts, null, now).map((p) => p.id), [432, 433]); // 410 — старый
  assert.deepEqual(newPosts(posts, 432, now).map((p) => p.id), [433]);
});

test('анонс отличается от обычного поста', () => {
  const [, ann, thanks] = parseChannelPage(html, 'ilhom_theatre');
  assert.equal(looksLikeAnnounce(ann!.text), true);
  assert.equal(looksLikeAnnounce(thanks!.text), false);
});

test('от ленты до сеансов: дата поста задаёт год, цена и язык найдены', () => {
  const ann = parseChannelPage(html, 'ilhom_theatre')[1]!;
  const r = parsePost(ann.text, ann.at);
  assert.deepEqual(r.sessions.map((s) => [s.date, s.time, s.title, s.year]), [['2026-12-18', '19:30', 'Асако', 2018], ['2026-12-25', '19:30', 'Счастливый час', 2015]]);
  assert.equal(r.price, 45000);
  assert.deepEqual(r.langs, ['original', 'subtitles']);
  assert.equal(r.registration, 'link');
});

test('имя канала из любой записи', () => {
  for (const s of ['@Ilhom_Theatre', 'https://t.me/ilhom_theatre', 't.me/s/ilhom_theatre/', 'ilhom_theatre']) assert.equal(normalizeChannel(s), 'ilhom_theatre');
  assert.equal(normalizeChannel('https://evil.com/x'), null);
});
