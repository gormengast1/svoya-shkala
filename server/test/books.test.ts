import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byAuthor, daysLeft, isbnOf, minutesLeft, perPage, sameBook } from '../src/domain/books.ts';
import { feltOk, toggleFelt, type Felt } from '../src/domain/felt.ts';
import { createBooks, plainText } from '../src/services/books.ts';

const G = { items: [
  { id: 'g1', volumeInfo: { title: 'Мастер и Маргарита', authors: ['М. А. Булгаков'], publishedDate: '2017-05-01', pageCount: 0, imageLinks: { thumbnail: 'http://books.google.com/books/content?id=g1&zoom=1&edge=curl&source=gbs_api' } } },
  { id: 'g2', volumeInfo: { title: 'Мастер и Маргарита: роман', authors: ['Михаил Афанасьевич Булгаков'], publishedDate: '1999', pageCount: 480 } },
  { id: 'g3', volumeInfo: { title: 'Энциклопедия «Мастер и Маргарита»', authors: ['Иван Петров'] } },
] };
const OL = { docs: [{ key: '/works/OL676009W', title: 'Мастер и Маргарита', author_name: ['Михаил Афанасьевич Булгаков'], first_publish_year: 1966, cover_i: 12, number_of_pages_median: 412 }] };
const FL = [
  { work_id: '9164', rusname: 'Мастер и  Маргарита', all_autor_rusname: 'Михаил Булгаков', year: '1967', name_show_im: 'роман' },
  { work_id: 5, rusname: 'Мастер и Маргарита', all_autor_rusname: 'Критик', name_show_im: 'статья' },
];
const net = (seen: string[] = [], down: string[] = []) =>
  (async (u: URL) => {
    seen.push(u.href);
    if (down.some((d) => u.host.includes(d))) return new Response('', { status: 403 });
    if (u.host.includes('google')) return Response.json(G);
    if (u.host.includes('openlibrary')) return Response.json(OL);
    if (u.pathname.startsWith('/work/')) return Response.json({ work_id: '9164', work_name: 'Мастер и Маргарита', work_year: '1967', authors: [{ type: 'autor', name: 'Михаил Булгаков' }], image: '/images/editions/big/31603', work_description: '[b]Роман[/b] о визите' });
    return Response.json(FL);
  }) as typeof fetch;

test('одна книга из трёх баз складывается в одну строку', async () => {
  const seen: string[] = [];
  const books = createBooks('SECRET', net(seen));
  const r = await books.search('мастер и маргарита');
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.items[0], {
    refs: { google: 'g1', openlibrary: 'OL676009W', fantlab: 9164 }, title: 'Мастер и Маргарита', authors: ['М. А. Булгаков'], year: 1966, pages: 480,
    cover: 'https://books.google.com/books/content?id=g1&zoom=1&source=gbs_api', overview: null, lang: 'ru',
  });
  await books.search(' Мастер и Маргарита');
  assert.equal(seen.length, 3); // второй раз из памяти
});

test('один источник молчит, поиск работает и ключ не попадает в ошибку', async () => {
  const r = await createBooks('SECRET', net([], ['google'])).search('мастер');
  assert.equal(r.items[0]!.cover, 'https://covers.openlibrary.org/b/id/12-L.jpg?default=false');
  assert.deepEqual(r.failed.map((f) => [f.source, String(f.error)]), [['google', 'Error: Google Books ответил 403']]);
});

test('карточка FantLab: картинка по адресу из ответа, описание без меток', async () => {
  const b = await createBooks(undefined, net()).get({ fantlab: 9164 });
  assert.deepEqual([b!.cover, b!.overview, b!.year], ['https://fantlab.ru/images/editions/big/31603', 'Роман о визите', 1967]);
  assert.equal(plainText('<p>Раз&nbsp;два</p><p><b>три</b></p>'), 'Раз два\nтри');
});

test('та же книга или другая', () => {
  const b = (title: string, ...authors: string[]) => ({ title, authors });
  assert.ok(sameBook(b('O‘tkan kunlar', 'Abdulla Qodiriy'), b("O'tkan kunlar", 'A. Qodiriy')));
  assert.ok(sameBook(b('Дюна (сборник)', 'Фрэнк Герберт'), b('Дюна', 'Герберт Фрэнк')));
  assert.ok(!sameBook(b('Анна Каренина', 'Лев Толстой'), b('Анна Каренина', 'Кир Булычёв')));
  assert.ok(!sameBook(b('Лавр', 'Евгений Водолазкин'), b('Лавр')));
});

test('сколько ещё читать', () => {
  assert.equal(minutesLeft(300, 440), 280);
  assert.equal(daysLeft(300, 440, [0, 0, 20, 10, 0, 30, 10]), 14);
  assert.equal(daysLeft(300, 440, [0, 0, 0, 0, 0, 0, 0]), null);
});

test('ISBN: с чертой и без, с ошибкой в цифре не принимаем', async () => {
  assert.deepEqual(['978-5-17-090831-8', 'ISBN 9785170908318', '5-17-090831-8', '080442957X', '9785170908317', 'мастер', '1984'].map(isbnOf), ['9785170908318', '9785170908318', '5170908318', '080442957X', null, null, null]);
  const seen: string[] = [];
  const r = await createBooks('k', net(seen)).search('978-5-17-090831-8');
  assert.equal(r.items[0]!.title, 'Мастер и Маргарита');
  assert.equal(seen.length, 2); // FantLab по номеру не ищет
  assert.ok(seen.every((u) => u.includes('isbn%3A9785170908318')), seen.join());
});

test('книги автора: порядок и инициалы не мешают, однофамильцы не попадают', () => {
  for (const [a, b] of [['Лев Толстой', 'Толстой Лев Николаевич'], ['Лев Толстой', 'Л. Н. Толстой'], ['Гомер', 'Гомер'], ["O'tkir Hoshimov", 'Oʻtkir Hoshimov']] as const) assert.ok(byAuthor(a, [b]) && byAuthor(b, [a]), `${a} / ${b}`);
  for (const [a, b] of [['Лев Толстой', 'Алексей Толстой'], ['Лев Толстой', 'А. Н. Толстой'], ['Лев Толстой', 'Толстой'], ['Лев Толстой', '']] as const) assert.ok(!byAuthor(a, [b]), `${a} / ${b}`);
});

test('своя скорость: по пяти минутам не судим, забытый секундомер не считаем', () => {
  assert.deepEqual([perPage(5, 10), perPage(40, 60), perPage(2, 300), perPage(0, 60)], [null, 1.5, null, null]);
  assert.equal(minutesLeft(100, 200, 1.5), 150);
});

test('какой была книга: до трёх слов и один темп', () => {
  let l: Felt[] = [];
  for (const x of ['sad', 'fast', 'clever', 'dark', 'slow', 'funny'] as const) l = toggleFelt(l, x);
  assert.deepEqual(l, ['clever', 'dark', 'funny', 'slow']);
  assert.deepEqual(toggleFelt(l, 'dark'), ['clever', 'funny', 'slow']);
  assert.deepEqual([feltOk(l), feltOk(['fast', 'slow']), feltOk(['sad', 'sad']), feltOk(['sad', 'dark', 'funny', 'tense'])], [true, false, false, false]);
});
