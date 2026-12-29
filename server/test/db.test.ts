import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { zipSync } from 'fflate';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { buildApp } from '../src/app.ts';
import { signInitData } from '../src/auth/initData.ts';
import { issueSession } from '../src/auth/session.ts';
import type { BotVoice } from '../src/bot/bots.ts';
import type { Config } from '../src/config.ts';
import { createDb } from '../src/db/client.ts';
import { blocks, entries, importRows, imports, jobQueue, pairs, progressEvents, quizzes, storyPictures, usedDays, userDays, users, userWorks, works, workTexts } from '../src/db/schema.ts';
import { registerHandlers } from '../src/jobs/handlers.ts';
import { createFaults, faultsText } from '../src/services/faults.ts';
import { openEveryone } from '../src/services/openProfile.ts';
import { remind } from '../src/services/reminders.ts';
import { dropOldStories } from '../src/api/story.ts';
import { decideEntry, decideReport, stamp } from '../src/services/moderation.ts';
import { getReturns, getStats, returnsText } from '../src/services/stats.ts';
import jpeg from 'jpeg-js';
import { createBooks } from '../src/services/books.ts';
import { paintOne, unpainted } from '../src/services/spines.ts';

const tashkent = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
import { createJobs } from '../src/jobs/queue.ts';
import { refreshAfisha } from '../src/services/cinema.ts';
import { findHot } from '../src/services/hotBooks.ts';
import { cityPage, filmHtml } from './afishaSite.ts';
import type { TmdbClient } from '../src/services/tmdb.ts';
import { quizTmdb } from './quizTmdb.ts';

// Настоящие запросы к PostgreSQL. Нужна пустая база:
//   TEST_DATABASE_URL=postgres://… npm test
const url = process.env.TEST_DATABASE_URL;
const SECRET = 's'.repeat(40);

test('база: карточка, «наравне», правка оценки, импорт со сбоями', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });

  const jobs = createJobs(db);
  const broken = new Set(['Сбой']);
  const tmdb = {
    async searchMovie(title: string, year?: number | null) {
      if (broken.delete(title)) throw new Error('TMDB 502'); // к следующему кругу TMDB «ожил»
      return title === 'Нет такого' ? [] : [{ id: String(title.length * 1000 + (year ?? 0)), title, originalTitle: title, year: year ?? null, posterPath: '/p.jpg' }];
    },
    movie: async () => ({ title: 'По-русски', runtime: 100, poster_path: '/p.jpg' }),
    trending: async () => [{ id: '1', title: 'Новинка', originalTitle: 'New', year: 2026, posterPath: '/n.jpg' }],
  } as unknown as TmdbClient;
  const said: string[] = [];
  registerHandlers({
    db, jobs, tmdb, bot: { notify: async (_: number, s: string) => void said.push(s) } as never,
    passGapSec: 0,
  });
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/app/', NODE_ENV: 'production' } as Config, db, jobs, tmdb, books: {} as never, ai: {} as never });
  t.after(() => app.close());

  const [u, other] = await db.insert(users).values([{ tgId: Date.now(), name: 'Я' }, { tgId: Date.now() + 1, name: 'Другой' }]).returning();
  const as = (id: string) => ({ authorization: `Bearer ${issueSession(id, SECRET)}` });
  const get = async (path: string) => (await app.inject({ url: `/v1${path}`, headers: as(u!.id) })).json();

  const films = await db.insert(works).values([
    { kind: 'film' as const, originalTitle: 'Сталкер', year: 1979, directors: ['Тарковский'], genres: ['Драма'] },
    { kind: 'film' as const, originalTitle: 'Solaris', year: 1972, directors: ['Тарковский'], genres: ['Драма'] },
    { kind: 'film' as const, originalTitle: 'Alien', year: 1979, directors: ['Скотт'] },
  ]).returning();
  const [stalker, solaris, alien] = films;
  await db.insert(workTexts).values({ workId: solaris!.id, lang: 'ru', title: 'Солярис', source: 'tmdb' });
  const post = (workId: string, rating: number | null, watchedOn: string, who = u!.id) =>
    app.inject({ method: 'POST', url: '/v1/entries', headers: as(who), payload: { workId, rating, watchedOn, clientId: crypto.randomUUID() } });
  await post(stalker!.id, 3, '2024-01-01');
  await post(stalker!.id, 4.5, '2025-01-01');
  await post(stalker!.id, null, '2026-01-01'); // пересмотр без оценки: действует прошлая
  await post(solaris!.id, 4.5, '2025-02-01');
  await post(alien!.id, 3, '2025-03-01');
  await post(alien!.id, 4.5, '2025-03-01', other!.id); // чужое не подмешиваем

  let card = await get(`/works/${stalker!.id}`);
  assert.equal(card.my.rating, 4.5);
  assert.equal(card.my.history.find((h: { id: string }) => h.id === card.my.ratedEntry).watchedOn, '2025-01-01');
  assert.deepEqual(card.more.map((m: { title: string; rating: number }) => [m.title, m.rating]), [['Солярис', 4.5]]);

  const { steps } = await get(`/works/${stalker!.id}/peers`);
  assert.deepEqual(steps[8].map((p: { title: string }) => p.title), ['Солярис']);
  assert.deepEqual(steps[5].map((p: { title: string }) => p.title), ['Alien']);

  // ряд и столбик считаются по одному правилу
  const counts: number[] = card.my.scale;
  steps.forEach((s: unknown[], i: number) => assert.equal(s.length + (i === 8 ? 1 : 0), counts[i]));

  const patch = (who: string) => app.inject({ method: 'PATCH', url: `/v1/entries/${card.my.ratedEntry}`, headers: as(who), payload: { rating: 5 } });
  assert.equal((await patch(other!.id)).statusCode, 404); // чужую запись не поправить
  assert.equal((await patch(u!.id)).statusCode, 200);
  card = await get(`/works/${stalker!.id}`);
  assert.deepEqual([card.my.rating, card.my.scale[9], card.my.scale[8]], [5, 1, 1]);

  const diary = await get('/me/diary');
  assert.ok(diary.items.some((i: { title: string }) => i.title === 'Солярис'), 'в дневнике русское название');

  // профиль: любимые, сетка, рецензии, «смотрел, не помню когда»
  const send = (method: 'PUT' | 'POST', path: string, payload: object) => app.inject({ method, url: `/v1${path}`, headers: as(u!.id), payload });
  assert.equal((await send('PUT', '/me/favorites', { ids: [solaris!.id, stalker!.id] })).statusCode, 200);
  assert.equal((await send('PUT', '/me/favorites', { ids: [crypto.randomUUID()] })).statusCode, 404);
  let profile = await get('/me/profile');
  assert.deepEqual(profile.favorites.map((f: { title: string }) => f.title), ['Солярис', 'Сталкер']);
  assert.deepEqual(profile.counts, { films: 3, books: 0, diary: 5, liked: 0, reviews: 0, want: 0, series: 0 });
  type Row = { title: string; rating: number };
  const grid = async (query: string) => (await get(`/me/films?${query}`)).items.map((f: Row) => [f.title, f.rating]);
  assert.deepEqual(await grid('sort=rating'), [['Сталкер', 5], ['Солярис', 4.5], ['Alien', 3]]);
  assert.deepEqual(await grid('rating=4.5'), [['Солярис', 4.5]]); // последняя оценка, а не любая из прошлых
  const page = await get('/me/films?limit=2');
  assert.deepEqual([page.items.length, page.total, page.next], [2, 3, 2]);
  await send('POST', '/entries', { workId: alien!.id, watchedOn: null, rating: null, liked: true, review: { body: 'Страшно', spoiler: true } });
  profile = await get('/me/profile');
  assert.deepEqual(profile.counts, { films: 3, books: 0, diary: 5, liked: 1, reviews: 1, want: 0, series: 0 });
  assert.deepEqual((await get('/me/reviews')).items.map((r: { title: string; body: string; spoiler: boolean }) => [r.title, r.body, r.spoiler]), [['Alien', 'Страшно', true]]);
  const alienCard = await get(`/works/${alien!.id}`);
  assert.equal(alienCard.my.history.at(-1).review, 'Страшно'); // без даты в конце
  assert.equal((await get('/popular')).items[0].title, 'Новинка');

  // импорт: одна строка падает, вторая не находится, остальные доезжают
  const [imp] = await db.insert(imports).values({ userId: u!.id, source: 'letterboxd', total: 3 }).returning();
  const row = (title: string) => ({
    importId: imp!.id, title, year: 2001,
    payload: { title, year: 2001, letterboxdUri: null, want: false, liked: true, favorite: title === 'Обычный' ? 3 : undefined, entries: [
      { watchedOn: '2020-01-01', rating: 2, rewatch: false, review: null, tags: [] },
      { watchedOn: '2021-01-01', rating: 3.5, rewatch: true, review: null, tags: [] },
    ] },
  });
  await db.insert(importRows).values([row('Обычный'), row('Сбой'), row('Нет такого')]);
  await jobs.send('import.run', { importId: imp!.id });
  const first = jobs.run(20_000);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(await createJobs(db).run(1000), 0); // разбирает кто-то один
  await first;
  const st = await get(`/imports/${imp!.id}`);
  assert.deepEqual([st.status, st.matched, st.notFound.length], ['done', 2, 1]);
  assert.match(said[0]!, /Перенесли 2 из 3/);

  const mine = await db.select({ d: entries.watchedOn, liked: entries.liked }).from(entries)
    .innerJoin(works, eq(works.id, entries.workId)).where(eq(works.originalTitle, 'Обычный')).orderBy(entries.watchedOn);
  assert.deepEqual(mine.map((e) => e.liked), [false, true]);
  const [w] = await db.select().from(works).where(eq(works.originalTitle, 'Обычный'));
  assert.deepEqual((await get('/me/profile')).favorites.map((f: { title: string }) => f.title), ['Солярис', 'Сталкер', 'По-русски']);
  assert.equal(w!.posterPath, '/p.jpg');
});

test('очередь: повтор после ошибки, отложенные, без дублей, замок', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  await db.delete(jobQueue);
  const jobs = createJobs(db);
  const seen: string[] = [];
  jobs.work('events.remind', async ({ n }) => void seen.push(String(n)));
  jobs.work('events.after', async () => {
    throw new Error('сбой');
  });
  await jobs.send('events.remind', { n: 1 }, { singletonKey: 'x' });
  await jobs.send('events.remind', { n: 2 }, { singletonKey: 'x' });
  await jobs.send('events.remind', { n: 3 }, { startAfter: 3600 });
  await jobs.send('events.after', {});
  assert.equal(await jobs.run(3000), 2);
  assert.deepEqual(seen, ['1']);
  const left = await db.select().from(jobQueue).orderBy(jobQueue.name);
  assert.deepEqual(left.map((j) => [j.name, j.attempts, j.failedAt]), [['events.after', 1, null], ['events.remind', 0, null]]);
  assert.match(left[0]!.error!, /сбой/);
  assert.ok(left[0]!.runAt.getTime() > Date.now() + 30_000);

  // оборванная задача: замок истёк, её берут снова
  await db.update(jobQueue).set({ lockedUntil: new Date(Date.now() - 1000), runAt: new Date(0) }).where(eq(jobQueue.name, 'events.remind'));
  await jobs.run(3000);
  assert.deepEqual(seen, ['1', '3']);

  // функцию заморозили посреди задачи: замок задачи ещё долгий, но хозяин очереди пропал
  await jobs.send('events.remind', { n: 4 });
  await db.update(jobQueue).set({ lockedUntil: new Date(Date.now() + 300_000) }).where(eq(jobQueue.name, 'events.remind'));
  await db.insert(jobQueue).values({ name: '_lease', key: 'lease', data: { owner: 'замёрз' }, lockedUntil: new Date(Date.now() - 1000), runAt: sql`'infinity'` });
  const both = [jobs.run(3000), jobs.run(3000)];
  assert.equal(both[0], both[1]); // второй запрос ждёт ту же работу
  await both[0];
  assert.deepEqual(seen, ['1', '3', '4']);

  // задача сдалась совсем: новая с тем же ключом всё равно встаёт
  await jobs.send('events.remind', { n: 5 }, { singletonKey: 'y', startAfter: 3600 });
  await db.update(jobQueue).set({ failedAt: new Date(), attempts: 4 }).where(eq(jobQueue.key, 'y'));
  await jobs.send('events.remind', { n: 6 }, { singletonKey: 'y' });
  await jobs.run(3000);
  assert.deepEqual(seen, ['1', '3', '4', '6']);
});

test('вход: без списка никого, дальше по списку', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const BOT = '1:test';
  const enter = async (id: number, ACCESS = '', token = BOT) => {
    const app = await buildApp({ config: { ACCESS, BOT_TOKEN: BOT, SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never });
    const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: 'Т' }) });
    p.set('hash', signInitData(p, token));
    const r = await app.inject({ method: 'POST', url: '/v1/auth/telegram', payload: { initData: p.toString() } });
    await app.close();
    return r.statusCode;
  };
  assert.equal(await enter(5001), 403);
  assert.equal(await enter(5001, '5001,5002'), 200);
  assert.equal(await enter(5003, 'all'), 200);
  assert.equal(await enter(5001, 'all', '2:чужой'), 401); // подпись не нашим ботом

  // читает не по-русски: при входе догружаем названия, русскому это не нужно
  const queued = async () => (await db.select().from(jobQueue).where(eq(jobQueue.name, 'catalog.translate'))).length;
  await db.delete(jobQueue);
  await enter(5003, 'all');
  assert.equal(await queued(), 0);
  await db.update(users).set({ lang: 'en' }).where(eq(users.tgId, 5003));
  await enter(5003, 'all');
  await enter(5003, 'all');
  assert.equal(await queued(), 1);
});

test('списки из Letterboxd: порядок и описания на месте, второй перенос не дублирует и правок не трогает', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const known = ['Heat', 'Ran', 'Stalker', 'Tulpan'];
  const tmdb = {
    searchMovie: async (q: string) => (known.includes(q) ? [{ id: 880_000 + known.indexOf(q), title: q, originalTitle: q, year: 1999, posterPath: null }] : []),
    movie: async (id: number) => ({ title: known[id - 880_000] }),
  } as unknown as TmdbClient;
  const jobs = createJobs(db);
  const said: string[] = [];
  registerHandlers({ db, jobs, tmdb, bot: { notify: async (_: number, text: string) => void said.push(text) } as never });
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs, tmdb, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const [me, other] = await db.insert(users).values([{ tgId: 7101, name: 'Л', handle: 'lists_a', openedAt: new Date() }, { tgId: 7102, name: 'М' }]).returning();
  const call = (id: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', path: string, payload?: object) =>
    app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(id, SECRET)}` }, payload });
  const list = (name: string, url: string, films: string[], about = '') =>
    `Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2024-04-01,${name},,${url},"${about}"\n\nPosition,Name,Year,URL,Description\n${films.map((f, i) => `${i + 1},${f},1999,https://boxd.it/x,${f === 'Ran' ? '"<i>Цвет</i>, и ещё раз цвет"' : ''}`).join('\n')}\n`;
  const move = async (files: Record<string, string>) => {
    const zip = zipSync(Object.fromEntries(Object.entries({ 'watched.csv': 'Date,Name,Year,Letterboxd URI\n2024-01-01,Heat,1999,https://boxd.it/h\n', ...files }).map(([k, v]) => [k, new TextEncoder().encode(v)])));
    const form = Buffer.concat([Buffer.from('--x\r\ncontent-disposition: form-data; name="file"; filename="a.zip"\r\n\r\n'), zip, Buffer.from('\r\n--x--\r\n')]);
    const r = await app.inject({ method: 'POST', url: '/v1/imports', headers: { authorization: `Bearer ${issueSession(me!.id, SECRET)}`, 'content-type': 'multipart/form-data; boundary=x' }, payload: form });
    assert.equal(r.statusCode, 202, r.body);
    await jobs.run(20_000);
    return (await call(me!.id, 'GET', `/imports/${r.json().id}`)).json();
  };

  const first = await move({
    'lists/best.csv': list('Лучшее', 'https://boxd.it/A', ['Stalker', 'Нет такого', 'Heat', 'Ran', 'Ran'], 'Первая строка\nи вторая'),
    'lists/empty.csv': list('Пустой', 'https://boxd.it/B', []),
    'deleted/lists/old.csv': list('Удалённый', 'https://boxd.it/C', ['Heat']),
  });
  assert.equal(first.status, 'done');
  assert.deepEqual(first.lists.map((l: { title: string; made?: boolean }) => [l.title, !!l.made]), [['Лучшее', true], ['Пустой', false]]);
  assert.match(said.at(-1)!, /Списков из Letterboxd: 1/);
  const id = first.lists[0].id;
  const page = async () => (await call(me!.id, 'GET', `/lists/${id}`)).json();
  let l = await page();
  assert.deepEqual([l.title, l.note, l.hidden, l.ranked], ['Лучшее', 'Первая строка\nи вторая', true, false]);
  assert.deepEqual(l.items.map((x: { title: string; note: string | null; seen: boolean }) => [x.title, x.note, x.seen]), [['Stalker', null, false], ['Heat', null, true], ['Ran', 'Цвет, и ещё раз цвет', false]]);
  assert.equal((await call(me!.id, 'GET', '/me/diary')).json().total, 0); // фильм из списка не стал просмотренным
  assert.equal((await call(me!.id, 'GET', '/me/profile')).json().counts.films, 1);

  // пока не показал, другим не виден; чужой человек показать не может
  assert.equal((await call(other!.id, 'GET', `/lists/${id}`)).statusCode, 404);
  assert.equal((await call(other!.id, 'POST', `/imports/${first.id}/lists/open`)).statusCode, 404);
  assert.equal((await call(me!.id, 'POST', `/imports/${first.id}/lists/open`)).statusCode, 200);
  assert.equal((await call(other!.id, 'GET', `/lists/${id}`)).statusCode, 200);

  // поменял название и порядок, потом прислал файл поновее
  await call(me!.id, 'PATCH', `/lists/${id}`, { title: 'Моё название' });
  await call(me!.id, 'PUT', `/lists/${id}/order`, { ids: l.items.map((x: { id: string }) => x.id).reverse() });
  const second = await move({ 'lists/best-2.csv': list('Лучшее', 'https://boxd.it/A', ['Tulpan', 'Stalker', 'Heat', 'Ran']) });
  assert.deepEqual([second.lists[0].id, second.lists[0].made], [id, false]);
  l = await page();
  assert.deepEqual([l.title, l.hidden, l.items.map((x: { title: string }) => x.title)], ['Моё название', false, ['Ran', 'Heat', 'Stalker', 'Tulpan']]);
  assert.equal((await call(me!.id, 'GET', '/me/lists')).json().items.length, 1);
});

test('киноквиз: один на всех за день, ответ не уходит заранее, передумать нельзя', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  let asked = 0;
  const tmdb = quizTmdb(() => asked++);
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const people = await db.insert(users).values(Array.from({ length: 5 }, (_, i) => ({ tgId: 7201 + i, name: `К${i}` }))).returning();
  const call = async (i: number, method: 'GET' | 'POST', payload?: object, lang = 'ru') =>
    app.inject({ method, url: '/v1/quiz', headers: { authorization: `Bearer ${issueSession(people[i]!.id, SECRET)}`, 'x-lang': lang }, payload });
  const first = (await call(0, 'GET')).json();
  const calls = asked;
  assert.equal(first.questions.length, 5);
  assert.doesNotMatch(JSON.stringify(first), /"right"|"rating":\d|"pick"/);
  assert.deepEqual((await call(1, 'GET')).json(), first); // второй раз не собираем
  assert.equal(asked, calls);
  assert.match((await call(1, 'GET', undefined, 'en')).json().questions[0].options[0].text, /^F\d/);

  const [saved] = await db.select().from(quizzes);
  const right = saved!.questions.map((q) => q.right);
  const answer = async (i: number, n: number, pick: number) => (await call(i, 'POST', { day: first.day, n, pick })).json();
  const wrong = (right[0]! + 1) % 4;
  let d = await answer(0, 0, wrong);
  assert.deepEqual([d.questions[0].pick, d.questions[0].right, d.score, d.questions[1].right], [wrong, right[0], 0, undefined]);
  d = await answer(0, 0, right[0]!); // передумал
  assert.deepEqual([d.questions[0].pick, d.score], [wrong, 0]);
  d = await answer(0, 3, 0); // через вопрос нельзя
  assert.equal(d.questions[3].pick, undefined);
  await Promise.all([answer(0, 1, right[1]!), answer(0, 1, right[1]!)]); // двойное нажатие
  for (let n = 2; n < 5; n++) d = await answer(0, n, right[n]!);
  assert.deepEqual([d.done, d.score, d.mean], [true, 4, null]);
  for (let i = 1; i < 5; i++) for (let n = 0; n < 5; n++) await answer(i, n, right[n]!);
  assert.equal((await call(0, 'GET')).json().mean, 4.8);
  assert.equal((await getStats(db)).quizToday, 5);
  assert.equal((await call(0, 'POST', { day: '2020-01-01', n: 0, pick: 0 })).statusCode, 409);
  assert.equal((await call(0, 'POST', { day: first.day, n: 0, pick: 7 })).statusCode, 400);
});

test('книги: цитаты, цель и полки видит только хозяин', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const [a, b] = await db.insert(users).values([7301, 7302].map((tgId) => ({ tgId, name: `Чтец${tgId}`, handle: `chtec${tgId}`, openedAt: new Date() }))).returning();
  const call = (who: typeof a, method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH', path: string, payload?: object) =>
    app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(who!.id, SECRET)}` }, payload });
  const [one, two, own] = await db.insert(works).values([{ title: 'Лавр' }, { title: 'Дюна' }, { title: 'Личная', by: a!.id }].map((w) => ({ kind: 'book' as const, originalTitle: w.title, addedBy: w.by ?? null, pages: 400 }))).returning();
  const [film] = await db.insert(works).values({ kind: 'film', originalTitle: 'Не книга' }).returning();

  // цитаты: страница по порядку, повтор не двоит, правка и возврат тем же запросом
  const n1 = crypto.randomUUID();
  const n2 = crypto.randomUUID();
  const note = { workId: one!.id, quote: true, page: 142, body: ' Секретная строка ' };
  assert.equal((await call(a, 'PUT', `/me/notes/${n1}`, note)).statusCode, 200);
  await call(a, 'PUT', `/me/notes/${n1}`, note);
  await call(a, 'PUT', `/me/notes/${n2}`, { ...note, quote: false, page: 7, body: 'Раньше' });
  assert.deepEqual((await call(a, 'GET', `/me/notes?work=${one!.id}`)).json().items.map((n: { body: string; page: number }) => [n.page, n.body]), [[7, 'Раньше'], [142, 'Секретная строка']]);
  assert.equal((await call(a, 'GET', '/me/books')).json().notes, 2);
  assert.equal((await call(a, 'PUT', `/me/notes/${crypto.randomUUID()}`, { ...note, workId: film!.id })).statusCode, 404);
  assert.equal((await call(a, 'PUT', `/me/notes/${crypto.randomUUID()}`, { ...note, body: '  ' })).statusCode, 400);
  // чужое
  assert.deepEqual((await call(b, 'GET', `/me/notes?work=${one!.id}`)).json().items, []);
  assert.equal((await call(b, 'PUT', `/me/notes/${n1}`, { ...note, body: 'Взлом' })).statusCode, 404);
  await call(b, 'DELETE', `/me/notes/${n1}`);
  assert.equal((await call(b, 'PUT', `/me/notes/${crypto.randomUUID()}`, { ...note, workId: own!.id })).statusCode, 404);
  assert.match((await call(a, 'GET', '/me/notes')).body, /Секретная строка/);
  for (const path of [`/people/${a!.handle}`, `/people/${a!.handle}/lists`, '/feed', `/works/${one!.id}/people`]) assert.doesNotMatch((await call(b, 'GET', path)).body, /Секретная|На бумаге/, path);
  const tossed = (await call(a, 'DELETE', `/me/notes/${n1}`)).json().trash;
  assert.equal((await call(a, 'GET', '/me/notes')).json().items.length, 1);
  assert.equal((await call(a, 'POST', `/me/trash/${tossed}/restore`)).statusCode, 200);
  assert.equal((await call(a, 'GET', '/me/notes')).json().items.length, 2);
  await call(a, 'DELETE', `/me/notes/${n1}`);

  // цель: книга дважды за год — одна, фильмы и прошлый год не в счёт
  const year = Number(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 4));
  await db.insert(entries).values([
    { workId: one!.id, watchedOn: `${year}-01-01` }, { workId: one!.id, watchedOn: `${year}-01-01`, rewatch: true }, { workId: two!.id, watchedOn: `${year - 1}-12-31` }, { workId: film!.id, watchedOn: `${year}-01-01` }, { workId: own!.id, watchedOn: null },
  ].map((e) => ({ userId: a!.id, source: 'manual' as const, ...e })));
  assert.equal((await call(a, 'PUT', '/me/goal', { year, books: 24 })).statusCode, 200);
  const goal = (await call(a, 'GET', '/me/books')).json().goal;
  assert.deepEqual([goal.year, goal.books, goal.done], [year, 24, 1]);
  assert.equal((await call(a, 'PUT', '/me/goal', { year: year - 1, books: 5 })).statusCode, 400);
  assert.equal((await call(b, 'GET', '/me/books')).json().goal, null);
  await call(a, 'PUT', '/me/goal', { year, books: null });
  assert.equal((await call(a, 'GET', '/me/books')).json().goal, null);

  // полка: закрыта от других, книга стоит на двух сразу
  const shelf = (await call(a, 'POST', '/me/lists', { title: 'На бумаге', shelf: true, hidden: true, workId: one!.id })).json().id;
  const again = (await call(a, 'POST', '/me/lists', { title: 'Перечитать', shelf: true, hidden: true, workId: one!.id })).json().id;
  const mine = (await call(a, 'GET', `/me/lists?work=${one!.id}`)).json().items;
  assert.deepEqual(mine.map((l: { shelf: boolean; has: boolean }) => [l.shelf, l.has]), [[true, true], [true, true]]);
  assert.notEqual(shelf, again);
  assert.equal((await call(b, 'GET', `/lists/${shelf}`)).statusCode, 404);
});

test('вход открыт всем: чужие записи не видны и не меняются, статистика считает людей', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const BOT = '1:test';
  const app = await buildApp({ config: { ACCESS: 'all', BOT_TOKEN: BOT, SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const enter = async (id: number) => {
    const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: `Т${id}` }) });
    p.set('hash', signInitData(p, BOT));
    const r = (await app.inject({ method: 'POST', url: '/v1/auth/telegram', payload: { initData: p.toString() } })).json();
    const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', path: string, payload?: object) =>
      app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${r.token}` }, payload });
    return { id: r.user.id as string, call };
  };
  const before = await getStats(db);
  const a = await enter(7001);
  const b = await enter(7002);
  await enter(7001); // второй раз за день — тот же человек

  const [film] = await db.insert(works).values({ kind: 'film', originalTitle: 'Чужое', year: 2001, countries: ['UZ', 'FR'] }).returning();
  const made = (await a.call('POST', '/entries', { workId: film!.id, rating: 5, liked: true, watchedOn: '2026-05-01', review: { body: 'Личное' } })).json();
  await a.call('PUT', `/me/want/${film!.id}`);
  await a.call('PUT', '/me/favorites', { ids: [film!.id] });
  const [imp] = await db.insert(imports).values({ userId: a.id, source: 'letterboxd', status: 'done' }).returning();

  // всё, что отдаёт второму человеку сервер, не должно упоминать чужой фильм
  for (const path of ['/me/diary', '/me/diary?year=2026', '/me/films', '/me/films?min=4', '/me/reviews', '/me/want', '/me/profile', '/me/year?year=2026', '/me/scale', '/me/lists', '/me/books', '/me/notes', '/me/trash', '/me/countries', '/me/films?country=UZ']) {
    const r = await b.call('GET', path);
    assert.equal(r.statusCode, 200, path);
    assert.doesNotMatch(r.body, /Чужое|Личное/, path);
  }
  assert.match((await a.call('GET', '/me/reviews')).body, /Личное/);
  const card = (await b.call('GET', `/works/${film!.id}`)).json();
  assert.deepEqual([card.my.rating, card.my.history, card.want, card.community], [null, [], false, { average: null, watchers: 0 }]);
  assert.equal((await b.call('PATCH', `/entries/${made.id}`, { rating: 1 })).statusCode, 404);
  assert.equal((await b.call('DELETE', `/entries/${made.id}`)).statusCode, 404);
  assert.equal((await b.call('GET', `/imports/${imp!.id}`)).statusCode, 404);
  assert.equal((await b.call('POST', `/imports/${imp!.id}/lists/open`)).statusCode, 404);
  assert.equal((await a.call('GET', '/me/diary')).json().items[0].rating, 5);

  // удалённое возвращается каким было, но только хозяину
  await a.call('PATCH', `/entries/${made.id}`, { hidden: true });
  const gone = (await a.call('DELETE', `/entries/${made.id}`)).json().trash;
  assert.deepEqual((await a.call('GET', '/me/reviews')).json().items, []);
  assert.doesNotMatch((await b.call('GET', '/me/trash')).body, /Чужое|Личное/);
  assert.equal((await b.call('POST', `/me/trash/${gone}/restore`)).statusCode, 404);
  await b.call('DELETE', '/me/trash');
  assert.match((await a.call('GET', '/me/trash')).body, /Чужое.*Личное/);
  assert.equal((await a.call('POST', `/me/trash/${gone}/restore`)).statusCode, 200);
  const back = (await a.call('GET', `/works/${film!.id}`)).json().my;
  assert.deepEqual([back.rating, back.history[0].id, back.history[0].watchedOn, back.history[0].hidden, back.history[0].review], [5, made.id, '2026-05-01', true, 'Личное']);
  assert.equal((await a.call('GET', '/me/scale')).json().state.total, 1);
  assert.equal((await a.call('POST', `/me/trash/${gone}/restore`)).statusCode, 404);
  // рецензия отдельно; если за это время написал новую, старая её не затирает
  const word = (await a.call('DELETE', `/entries/${made.id}/review`)).json().trash;
  await a.call('PUT', `/entries/${made.id}/review`, { body: 'Личное новое' });
  assert.equal((await a.call('POST', `/me/trash/${word}/restore`)).statusCode, 409);
  await a.call('DELETE', `/entries/${made.id}/review`);
  assert.equal((await a.call('POST', `/me/trash/${word}/restore`)).statusCode, 200);
  assert.match((await a.call('GET', '/me/reviews')).body, /"Личное"/);
  await a.call('DELETE', '/me/trash');
  assert.deepEqual((await a.call('GET', '/me/trash')).json().items, []);

  // без входа ничего, неоткрытых разделов нет
  for (const path of ['/me', '/me/series', '/splices', '/events', '/clubs', '/me/organizer', '/me/diary', '/me/profile', '/search?q=x', `/works/${film!.id}`]) assert.equal((await app.inject({ url: `/v1${path}` })).statusCode, 401, path);
  assert.equal((await b.call('GET', '/dating')).statusCode, 404);
  assert.equal((await b.call('PUT', '/dating/profile', {})).statusCode, 404);

  const after = await getStats(db);
  assert.equal(after.people - before.people, 2);
  assert.equal(after.day - before.day, 2);
  assert.equal(after.days.length, 7);
  assert.equal(after.days[6]!.n, after.day);

  // зацикленный клиент упирается в предел, второй человек этого не замечает
  let last = 200;
  for (let i = 0; i < 320 && last === 200; i++) last = (await a.call('GET', '/me/scale')).statusCode;
  assert.equal(last, 429);
  assert.equal((await b.call('GET', '/me/scale')).statusCode, 200);
});

test('сбои: без личного, одинаковые вместе, автору один раз', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const told: string[] = [];
  const fault = createFaults(db, async (s) => void told.push(s));
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never, fault });
  t.after(() => app.close());
  app.get('/v1/boom/:id', () => db.execute(sql`select ${'Моя рецензия'}::int`));
  const [a, b] = await db.insert(users).values([{ tgId: 8001, name: 'А' }, { tgId: 8002, name: 'Б' }]).returning();
  const as = (id: string) => ({ authorization: `Bearer ${issueSession(id, SECRET)}` });

  assert.equal((await app.inject({ url: '/v1/boom/1', headers: as(a!.id) })).statusCode, 500);
  await app.inject({ url: '/v1/boom/2', headers: as(b!.id) });
  await app.inject({ url: '/v1/boom/3', headers: as(b!.id) });
  assert.equal(told.length, 1);
  let text = await faultsText(db);
  assert.match(text, /GET \/v1\/boom\/:id[^]*invalid input syntax[^]*Сколько раз: 3, людей: 2/);
  assert.doesNotMatch(text + told[0], /рецензия/);

  const send = (payload: object, headers = as(a!.id)) => app.inject({ method: 'POST', url: '/v1/faults', headers, payload });
  const bug = { screen: 'film', version: 'abc1234', message: "TypeError: Cannot read properties of undefined (reading 'map')", stack: 'at x (https://k.app/assets/index-A1.js:1:2345)' };
  assert.equal((await send(bug)).statusCode, 200);
  assert.equal(told.length, 1); // мелкое только по команде
  await send({ ...bug, crash: true, message: 'Error: «Тайное кино» 1:AAAAAAAAAAAAAAAAAAAAAAAA' });
  assert.equal(told.length, 2);
  assert.equal((await send(bug, {} as never)).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: '/v1/faults', headers: { ...as(a!.id), 'content-type': 'application/json' }, payload: '{' })).statusCode, 400);
  text = await faultsText(db);
  assert.match(text, /reading 'map'[^]*index-A1\.js:1:2345/);
  assert.doesNotMatch(text, /Тайное|AAAA|k\.app/);
});

test('книги: полка, страницы, дочитал и отменил, своя книга и фото только хозяину', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const books = createBooks('k', (async (u: URL) => {
    if (u.host.includes('google')) return Response.json({ id: 'gLavr', volumeInfo: { title: 'Лавр', authors: ['Евгений Водолазкин'], publishedDate: '2019', pageCount: 440, imageLinks: { thumbnail: 'http://books.google.com/x?id=gLavr&edge=curl' } } });
    return new Response('', { status: 503 });
  }) as typeof fetch);
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books, ai: {} as never });
  t.after(() => app.close());
  const [a, b] = await db.insert(users).values([{ tgId: 9001, name: 'А' }, { tgId: 9002, name: 'Б' }]).returning();
  const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, payload?: object) =>
    app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(who, SECRET)}` }, payload });
  const card = async (id: string, who = a!.id) => (await call(who, 'GET', `/works/${id}`)).json();

  const { id } = (await call(a!.id, 'POST', '/books', { google: 'gLavr', openlibrary: 'OL1W' })).json();
  assert.equal((await call(b!.id, 'POST', '/books', { google: 'gLavr' })).json().id, id); // одна карточка на всех
  let c = await card(id);
  assert.deepEqual([c.title, c.work.directors, c.reading.status, c.reading.pages, c.sources[0].name], ['Лавр', ['Евгений Водолазкин'], null, 440, 'Google Books']);

  assert.deepEqual((await call(a!.id, 'PUT', `/me/books/${id}`, { status: 'in_progress' })).json(), { status: 'in_progress', page: 0, pages: 440 });
  await call(a!.id, 'PUT', `/me/books/${id}`, { page: 40 });
  await call(a!.id, 'PUT', `/me/books/${id}`, { page: 30 });
  c = await card(id);
  assert.deepEqual([c.reading.page, c.reading.week.length, c.reading.week[6]], [30, 7, 30]);
  assert.equal((await call(a!.id, 'PUT', `/me/books/${id}`, { page: 9999 })).json().page, 440); // дальше конца не уйти
  await call(a!.id, 'PUT', `/me/books/${id}`, { page: 30 });

  const done = (await call(a!.id, 'POST', '/entries', { workId: id, rating: 4.5, watchedOn: '2026-12-20' })).json();
  assert.deepEqual((await call(a!.id, 'GET', '/me/books')).json().items.map((x: { status: string; rating: number }) => [x.status, x.rating]), [['done', 4.5]]);
  // для стопок и месяца: когда дочитал и с какого дня читал; цвета корешка считаются один раз и не ходят по чужим адресам
  const shelf = async () => (await call(a!.id, 'GET', '/me/books')).json();
  let mine = await shelf();
  assert.deepEqual([mine.items[0].dones, mine.items[0].spine, mine.painting], [['2026-12-20'], null, 1]);
  const [cover] = await unpainted(db, a!.id);
  const asked: string[] = [];
  const pic = jpeg.encode({ width: 8, height: 8, data: Buffer.from(Array.from({ length: 64 }, () => [200, 16, 46, 255]).flat()) }, 95).data;
  await assert.rejects(paintOne(db, cover!, (async () => new Response('', { status: 503 })) as typeof fetch));
  assert.equal((await shelf()).painting, 1); // источник молчит: спросим ещё раз
  await paintOne(db, cover!, (async (u: URL) => (asked.push(u.host), new Response(pic))) as typeof fetch);
  await paintOne(db, 'https://127.0.0.1/x.jpg', (async (u: URL) => (asked.push(u.host), new Response(pic))) as typeof fetch);
  assert.deepEqual(asked, ['books.google.com']);
  mine = await shelf();
  assert.deepEqual([mine.painting, mine.items[0].spine.length], [0, 2]);
  // книга не попадает в фильмы: счётчики, итоги и шкала у них свои
  assert.equal((await call(a!.id, 'GET', '/me/films')).json().total, 0);
  assert.equal((await call(a!.id, 'GET', '/me/year?year=2026')).json().films, 0);
  assert.equal((await call(a!.id, 'GET', '/me/scale')).json().state.total, 0);
  const p = (await call(a!.id, 'GET', '/me/profile')).json();
  assert.deepEqual([p.counts.films, p.counts.books, p.counts.want, p.years], [0, 1, 0, [{ year: 2026, n: 0, books: 1 }]]);
  const read = (await call(a!.id, 'DELETE', `/entries/${done.id}`)).json().trash;
  assert.equal((await card(id)).reading.status, 'in_progress');
  // вернул запись: книга снова прочитана; убрал книгу с полки и вернул: страницы на месте
  await call(a!.id, 'POST', `/me/trash/${read}/restore`);
  assert.equal((await card(id)).reading.status, 'done');
  await call(a!.id, 'DELETE', `/entries/${done.id}?forget=1`);
  const whole = (await card(id)).reading;
  const shelfGone = (await call(a!.id, 'DELETE', `/me/books/${id}`)).json().trash;
  assert.equal((await card(id)).reading.status, null);
  await call(a!.id, 'POST', `/me/trash/${shelfGone}/restore`);
  assert.deepEqual((await card(id)).reading, whole);
  assert.deepEqual((await call(a!.id, 'GET', '/me/trash')).json().items, []);
  assert.deepEqual([(await shelf()).items[0].dones, (await shelf()).items[0].began], [[], tashkent()]);

  // секундомер, журнал по дням и своя скорость; отменил отметку — ушло и время
  await call(a!.id, 'PUT', `/me/books/${id}`, { page: 70, minutes: 60 });
  await call(a!.id, 'PUT', `/me/books/${id}`, { page: 90, minutes: 500 });
  await call(a!.id, 'PUT', `/me/books/${id}`, { page: 70 });
  c = await card(id);
  assert.deepEqual([c.reading.days, c.reading.speed, (await shelf()).speed], [[{ day: tashkent(), pages: 70, minutes: 60 }], 1.5, 1.5]);
  // слова о книге: своё сразу, чужое от пяти человек и только общее; спрятанное «Только я» не считается
  const felt = (who: string, l: string[]) => call(who, 'PATCH', `/me/books/${id}`, { felt: l });
  assert.equal((await felt(a!.id, ['sad', 'slow'])).statusCode, 200);
  assert.equal((await felt(b!.id, ['sad'])).statusCode, 404); // книги нет на полке
  assert.equal((await felt(a!.id, ['fast', 'slow'])).statusCode, 400);
  const crowd = await db.insert(users).values(Array.from({ length: 4 }, (_, i) => ({ tgId: 9180 + i, name: 'Ч' }))).returning();
  for (const [i, u] of crowd.entries()) {
    await call(u.id, 'POST', '/entries', { workId: id, rating: null, watchedOn: null, hidden: i === 3 });
    await felt(u.id, i ? ['sad', 'dark'] : ['funny']);
  }
  assert.deepEqual([(await card(id)).reading.felt, (await card(id)).reading.said], [['sad', 'slow'], []]);
  await db.update(entries).set({ hidden: false }).where(eq(entries.userId, crowd[3]!.id));
  assert.deepEqual((await card(id)).reading.said, ['sad', 'dark']);

  // своя книга и фото чужим не видны
  const own = (await call(a!.id, 'POST', '/books/own', { title: "O'tkan kunlar", author: 'Abdulla Qodiriy', pages: 400 })).json().id;
  assert.equal((await call(a!.id, 'POST', '/books/own', { title: 'O‘tkan kunlar', author: 'Qodiriy' })).statusCode, 201); // другой апостроф: другая запись, это не страшно
  // большой скачок с нуля не темп, и его отмена не съедает следующие страницы
  for (const page of [300, 0, 50]) await call(a!.id, 'PUT', `/me/books/${own}`, { page });
  assert.equal((await card(own)).reading.week[6], 50);
  await call(a!.id, 'PUT', `/me/books/${own}`, { status: 'want' });
  assert.equal((await call(b!.id, 'GET', `/works/${own}`)).statusCode, 404);
  assert.equal((await call(b!.id, 'PUT', `/me/books/${own}`, { status: 'want' })).statusCode, 404);
  assert.equal((await call(b!.id, 'POST', '/entries', { workId: own, rating: 1 })).statusCode, 404);
  assert.equal((await call(b!.id, 'GET', '/search?kind=book&q=kunlar')).json().local.length, 0);
  assert.equal((await call(a!.id, 'GET', '/search?kind=book&q=qodiriy')).json().local.length, 2);
  assert.equal((await call(b!.id, 'GET', '/me/books')).json().items.length, 0);

  const photo = (bytes: Buffer) => {
    const head = '--x\r\nContent-Disposition: form-data; name="file"; filename="c.jpg"\r\nContent-Type: image/jpeg\r\n\r\n';
    return app.inject({
      method: 'POST', url: `/v1/me/books/${own}/cover`, payload: Buffer.concat([Buffer.from(head), bytes, Buffer.from('\r\n--x--\r\n')]),
      headers: { authorization: `Bearer ${issueSession(a!.id, SECRET)}`, 'content-type': 'multipart/form-data; boundary=x' },
    });
  };
  assert.equal((await photo(Buffer.from('<svg onload=alert(1)>'))).statusCode, 400);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const { poster } = (await photo(jpg)).json();
  assert.deepEqual((await app.inject({ url: poster })).rawPayload, jpg);
  assert.equal((await card(own)).work.posterPath, poster);
  await call(a!.id, 'DELETE', `/me/books/${own}/cover`);
  assert.equal((await app.inject({ url: poster })).statusCode, 404);

  // удаление человека забирает и его книги
  await db.delete(users).where(eq(users.id, a!.id));
  assert.equal(await db.$count(works, eq(works.id, own)), 0);
});

test('итоги года: подробности догружаются, картинка уходит только хозяину', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const jobs = createJobs(db);
  const asked: number[] = [];
  const tmdb = {
    movie: async (id: number) => {
      asked.push(id);
      if (id === 900404) throw new Error('TMDB 404 на /movie/900404');
      return {
        title: 'Русское', runtime: 90, vote_average: 7.4, vote_count: 321, credits: { cast: [{ name: 'Актриса' }], crew: [{ job: 'Director', name: 'Режиссёр' }] },
        keywords: { keywords: [{ name: 'loneliness' }] }, translations: { translations: [{ iso_639_1: 'en', data: { title: 'English' } }] },
      };
    },
  } as unknown as TmdbClient;
  registerHandlers({ db, jobs, tmdb, bot: {} as never });
  const sent: number[] = [];
  let on = true;
  const app = await buildApp({
    config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs, tmdb, books: {} as never, ai: {} as never,
    sendPicture: async (id) => (on && sent.push(id), on),
  });
  t.after(() => app.close());
  const [u] = await db.insert(users).values([{ tgId: 9101, name: 'Я' }]).returning();
  const headers = { authorization: `Bearer ${issueSession(u!.id, SECRET)}` };
  const films = await db.insert(works).values([
    { kind: 'film' as const, tmdbId: 900001, originalTitle: 'One', year: 2020 },
    { kind: 'film' as const, tmdbId: 900404, originalTitle: 'Gone', year: 1990 },
    { kind: 'film' as const, tmdbId: 900003, originalTitle: 'Old', year: 1950 },
  ]).returning();
  await db.insert(entries).values([
    { userId: u!.id, workId: films[0]!.id, watchedOn: '2026-02-01', rating2: 9 },
    { userId: u!.id, workId: films[1]!.id, watchedOn: '2026-02-02', rating2: 4 },
    { userId: u!.id, workId: films[2]!.id, watchedOn: '2025-02-02', rating2: 4 },
    { userId: u!.id, workId: films[2]!.id, watchedOn: '2026-02-03', unfinishedAtMin: 10 },
  ]);
  const get = async (lang = 'ru') => (await app.inject({ url: '/v1/me/year?year=2026&today=2026-12-27', headers: { ...headers, 'x-lang': lang } })).json();

  assert.deepEqual([(await get()).waiting, (await get()).films], [2, 2]);
  await jobs.run(5000);
  assert.deepEqual(asked.filter((x) => x > 900000).sort(), [900001, 900404]); // прошлый год не трогаем, одна задача на два открытия
  const r = await get('en');
  assert.equal(r.waiting, 0);
  assert.equal(r.works[films[0]!.id].title, 'English');
  assert.deepEqual(r.above, [{ id: films[0]!.id, mine: 4.5, all: 3.7 }]);
  assert.deepEqual(r.past, { films: 1, whole: false });

  // профиль и итоги называют одно число: повтор, недосмотренный, фильм без даты и книга его не меняют
  const [book] = await db.insert(works).values({ kind: 'book', originalTitle: 'Книга' }).returning();
  await db.insert(entries).values([
    { userId: u!.id, workId: films[0]!.id, watchedOn: '2026-12-31', rewatch: true },
    { userId: u!.id, workId: films[2]!.id, watchedOn: null },
    { userId: u!.id, workId: book!.id, watchedOn: '2026-05-05' },
  ]);
  const years = (await app.inject({ url: '/v1/me/profile', headers })).json().years as { year: number; n: number }[];
  for (const year of [2025, 2026]) {
    const recap = (await app.inject({ url: `/v1/me/year?year=${year}&today=2027-01-01`, headers })).json();
    assert.equal(years.find((y) => y.year === year)!.n, recap.films, `${year}`);
    if (year === 2025) assert.equal(recap.read, null);
  }

  // книги стоят отдельно: число страниц из своего издания, брошенная и прошлогодняя не считаются
  const [second] = await db.insert(works).values({ kind: 'book', originalTitle: 'Вторая', pages: 300, directors: ['Автор'] }).returning();
  await db.insert(entries).values([
    { userId: u!.id, workId: second!.id, watchedOn: '2026-06-01', rating2: 9 },
    { userId: u!.id, workId: book!.id, watchedOn: '2025-06-01', unfinishedAtMin: 1 },
  ]);
  const put = await app.inject({ method: 'PUT', url: `/v1/me/books/${second!.id}`, headers, payload: { pages: 250 } });
  assert.equal(put.statusCode, 200);
  assert.equal((await app.inject({ method: 'PUT', url: '/v1/me/goal', headers, payload: { year: 2026, books: 5 } })).statusCode, 200);
  const { read } = await get();
  assert.deepEqual(read.books.map((b: { title: string }) => b.title), ['Вторая', 'Книга']);
  assert.deepEqual([read.pages, read.noPages, read.average, read.goal, read.thickest], [250, 1, 4.5, 5, null]);

  const send = (bytes: number[]) => {
    const body = new FormData();
    body.append('file', new Blob([Buffer.from(bytes)], { type: 'image/jpeg' }), 'y.jpg');
    const q = new Request('http://x', { method: 'POST', body });
    return q.arrayBuffer().then((b) => app.inject({ method: 'POST', url: '/v1/me/year/picture', headers: { ...headers, 'content-type': q.headers.get('content-type')! }, payload: Buffer.from(b) }));
  };
  assert.equal((await send([0xff, 0xd8, 0xff, 1])).statusCode, 200);
  assert.deepEqual(sent, [9101]);
  assert.equal((await send([1, 2, 3])).statusCode, 400);
  on = false;
  assert.equal((await send([0xff, 0xd8, 0xff, 1])).statusCode, 409);
  assert.equal((await app.inject({ method: 'POST', url: '/v1/me/year/picture' })).statusCode, 401);
});

// Каждое однажды было сломано (аудит 27 декабря)
test('аудит: поиск, чужая книга, кривые значения, обход счётчика, бомба, средняя', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const jobs = createJobs(db);
  const mark = Date.now();
  const tmdb = {
    searchMovie: async (q: string) => (q.includes('молчит') ? new Promise(() => {}) : [{ id: String(mark % 1e9), title: 'Уже есть' }, { id: '77', title: 'Новый' }]),
    movie: async () => { throw new Error('TMDB 404 на /movie/1'); },
  };
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs, tmdb: tmdb as never, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const people = await db.insert(users).values(Array.from({ length: 7 }, (_, i) => ({ tgId: mark * 10 + i, name: `Т${i}` }))).returning();
  const [a, b] = people;
  const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, payload?: object) =>
    app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(who, SECRET)}` }, payload });

  // точное название первым, даже когда похожих больше двадцати; из TMDB без повторов
  const word = `зета${mark}`;
  await db.insert(works).values(Array.from({ length: 25 }, (_, i) => ({ kind: 'film' as const, originalTitle: `${word} часть ${i}`, popularity: 100 + i })));
  const [exact] = await db.insert(works).values({ kind: 'film', originalTitle: word.toUpperCase(), popularity: 1, tmdbId: mark % 1e9 }).returning();
  const found = (await call(a!.id, 'GET', `/search?kind=film&q=${encodeURIComponent(word)}`)).json();
  assert.equal(found.local[0].id, exact!.id);
  assert.equal(found.local[1].title, `${word} часть 24`);
  assert.deepEqual(found.external.map((x: { title: string }) => x.title), ['Новый']);
  assert.equal((await call(a!.id, 'GET', '/search?kind=film&q=%25%25')).json().local.length, 0); // «%» не значит «всё»
  await db.insert(works).values({ kind: 'film', originalTitle: `молчит${mark}` });
  assert.equal((await call(a!.id, 'GET', `/search?kind=film&q=${encodeURIComponent(`молчит${mark}`)}`)).json().local.length, 1);

  // своя книга другому не достаётся, даже если он знает её номер
  const own = (await call(a!.id, 'POST', '/books/own', { title: 'Личная' })).json().id;
  assert.equal((await call(b!.id, 'PUT', `/me/want/${own}`)).statusCode, 404);
  assert.equal((await call(b!.id, 'PUT', '/me/favorites', { ids: [own] })).statusCode, 404);
  assert.equal((await call(b!.id, 'GET', `/works/${own}/peers`)).statusCode, 404);

  // невозможные значения: понятный отказ, а не сбой сервера
  const bad: [Parameters<typeof call>[1], string, object?][] = [
    ['POST', '/entries', { workId: exact!.id, unfinishedAtMin: 99_999 }],
    ['POST', '/entries', { workId: exact!.id, watchedOn: '2026-02-31' }],
    ['POST', '/entries', { workId: exact!.id, watchedOn: '2099-01-01' }],
    ['POST', '/entries', { workId: exact!.id, review: { body: 'a\u0000b' } }],
    ['GET', '/search?q=%00a'],
    ['POST', '/works/tmdb/99999999999'],
  ];
  for (const [method, path, body] of bad) assert.equal((await call(a!.id, method, path, body)).statusCode, 400, JSON.stringify(body ?? path));
  assert.equal((await call(a!.id, 'PATCH', '/me/settings', {})).statusCode, 200);
  assert.equal((await call(a!.id, 'POST', '/works/tmdb/1')).statusCode, 404);

  // среднюю показываем, когда оценили пятеро, а не посмотрели
  await db.insert(entries).values(people.slice(2).map((p, i) => ({ userId: p.id, workId: exact!.id, rating2: i ? null : 3 })));
  assert.equal((await call(a!.id, 'GET', `/works/${exact!.id}`)).json().community.average, null);

  // архив, который распаковался бы в сотни мегабайт
  const zip = zipSync(Object.fromEntries(['diary', 'watched', 'ratings'].map((n) => [`${n}.csv`, new Uint8Array(12e6)])));
  const form = Buffer.concat([Buffer.from('--x\r\ncontent-disposition: form-data; name="file"; filename="a.zip"\r\n\r\n'), zip, Buffer.from('\r\n--x--\r\n')]);
  const bomb = await app.inject({ method: 'POST', url: '/v1/imports', headers: { authorization: `Bearer ${issueSession(a!.id, SECRET)}`, 'content-type': 'multipart/form-data; boundary=x' }, payload: form });
  assert.equal(bomb.json().error, 'too-big');

  // сдавшаяся задача не занимает ключ навсегда
  const key = `t${mark}`;
  await jobs.send('catalog.year', { n: 1 }, { singletonKey: key, startAfter: 9999 });
  await db.update(jobQueue).set({ failedAt: new Date(), attempts: 4 }).where(eq(jobQueue.key, key));
  await jobs.send('catalog.year', { n: 2 }, { singletonKey: key, startAfter: 9999 });
  const [job] = await db.delete(jobQueue).where(eq(jobQueue.key, key)).returning();
  assert.deepEqual([job!.failedAt, job!.attempts, job!.data], [null, 0, { n: 2 }]);

  // счётчик смотрит на маршрут: буква процентами его не обходит
  let last = 200;
  for (let i = 0; i < 70 && last === 200; i++) last = (await call(b!.id, 'GET', '/%73earch?kind=book&q=zz')).statusCode;
  assert.equal(last, 429);
});

test('выбор вдвоём: видно только общее и только двоим', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const told: unknown[] = [];
  const bot = { link: async (p: string) => `https://t.me/b?start=${p}`, pairJoined: async (tg: number, name: string) => void told.push([tg, name]) } as unknown as BotVoice;
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never, bot });
  t.after(() => app.close());
  const [a, b, c] = await db.insert(users).values([{ tgId: 8501, name: 'Аня Иванова' }, { tgId: 8502, name: 'Боря Петров' }, { tgId: 8503, name: 'Вера' }]).returning();
  const call = (id: string, method: 'GET' | 'POST', path: string, payload?: object) => app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(id, SECRET)}` }, payload });
  const [both, onlyA, onlyB, seen, book] = await db.insert(works).values([
    { kind: 'film' as const, originalTitle: 'Общий' }, { kind: 'film' as const, originalTitle: 'ТолькоАня' }, { kind: 'film' as const, originalTitle: 'ТолькоБоря' },
    { kind: 'film' as const, originalTitle: 'УжеВидел' }, { kind: 'book' as const, originalTitle: 'ОбщаяКнига' },
  ]).returning();
  const want = (userId: string, workId: string, status: 'want' | 'done' = 'want') => ({ userId, workId, status });
  await db.insert(userWorks).values([
    want(a!.id, both!.id), want(b!.id, both!.id), want(a!.id, onlyA!.id), want(b!.id, onlyB!.id), want(a!.id, seen!.id), want(b!.id, seen!.id, 'done'), want(a!.id, book!.id), want(b!.id, book!.id),
  ]);

  const { code, link } = (await call(a!.id, 'POST', '/pairs')).json();
  assert.match(link, /start=pair_[\w-]{22}$/);
  assert.equal((await call(a!.id, 'POST', '/pairs')).json().code, code); // вторая не плодится
  assert.deepEqual((await call(a!.id, 'GET', `/pairs/${code}`)).json(), { state: 'waiting', name: 'Аня' });
  assert.deepEqual((await call(b!.id, 'GET', `/pairs/${code}`)).json(), { state: 'invited', name: 'Аня' }); // до согласия ничего
  assert.equal((await call(a!.id, 'POST', `/pairs/${code}/join`)).json().state, 'waiting'); // сам с собой нельзя

  const joined = await call(b!.id, 'POST', `/pairs/${code}/join`);
  assert.deepEqual([joined.json().name, joined.json().total, joined.json().films.map((f: { title: string }) => f.title)], ['Аня', 1, ['Общий']]);
  const mine = await call(a!.id, 'GET', `/pairs/${code}`);
  assert.equal(mine.json().name, 'Боря');
  assert.doesNotMatch(joined.body + mine.body, /ТолькоАня|ТолькоБоря|УжеВидел|ОбщаяКнига|Иванова|Петров/);
  assert.deepEqual(told, [[8501, 'Боря']]);
  await call(b!.id, 'POST', `/pairs/${code}/join`);
  assert.equal(told.length, 1); // второй раз не пишем

  for (const [m, p] of [['GET', `/pairs/${code}`], ['POST', `/pairs/${code}/join`]] as const) assert.equal((await call(c!.id, m, p)).statusCode, 403);
  assert.equal((await app.inject({ url: `/v1/pairs/${code}` })).statusCode, 401);
  assert.equal((await call(c!.id, 'GET', '/pairs/коротко')).statusCode, 400);
  await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, b!.id));
  assert.equal((await call(a!.id, 'GET', `/pairs/${code}`)).statusCode, 404); // удалился
  await db.update(users).set({ deletedAt: null }).where(eq(users.id, b!.id));
  await db.update(pairs).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(pairs.code, code));
  assert.equal((await call(a!.id, 'GET', `/pairs/${code}`)).statusCode, 404); // сутки прошли
  assert.equal((await call(a!.id, 'POST', '/me/used', { what: 'blind' })).statusCode, 200);
  assert.equal((await call(a!.id, 'POST', '/me/used', { what: 'что-то' })).statusCode, 400);
});

test('возвращаются ли: неделя считается, только когда прошла целиком', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  await db.delete(users); // дальше считаем всех, кто есть
  const ago = (n: number) => new Date(Date.now() - n * 86_400_000);
  const day = (n: number) => new Date(ago(n).getTime() + 5 * 3_600_000).toISOString().slice(0, 10); // Ташкент
  const [old, gone, fresh] = await db.insert(users).values([
    { tgId: 8601, name: 'С', createdAt: ago(40) }, { tgId: 8602, name: 'У', createdAt: ago(40) }, { tgId: 8603, name: 'Н', createdAt: ago(10) },
  ]).returning();
  await db.insert(imports).values({ userId: old!.id, source: 'letterboxd', status: 'done' });
  await db.insert(userDays).values([{ userId: old!.id, day: day(33) }, { userId: old!.id, day: day(12) }, { userId: gone!.id, day: day(40) }, { userId: fresh!.id, day: day(2) }]);
  const [w] = await db.insert(works).values({ kind: 'film', originalTitle: 'Ф' }).returning();
  await db.insert(entries).values([
    { userId: old!.id, workId: w!.id, createdAt: ago(39) }, { userId: old!.id, workId: w!.id, createdAt: ago(12) },
    { userId: gone!.id, workId: w!.id, createdAt: ago(12), source: 'import' }, // перенос — не своя запись
  ]);
  await db.insert(usedDays).values([{ userId: old!.id, day: day(12), what: 'random' }, { userId: gone!.id, day: day(12), what: 'random' }]);
  const r = await getReturns(db);
  assert.deepEqual(r.groups[0], { name: 'Все', people: 3, one: 1, two: 1, weeks: [{ week: 1, ripe: 2, opened: 1, wrote: 0 }, { week: 2, ripe: 2, opened: 0, wrote: 0 }, { week: 4, ripe: 2, opened: 1, wrote: 1 }] });
  assert.deepEqual(r.groups.slice(1, 3).map((g) => [g.name, g.people]), [['Начали с нуля', 2], ['Перенесли Letterboxd', 1]]);
  assert.deepEqual(r.picked, [{ what: 'random', people: 2, wrote: 1 }]);
  const text = returnsText(r);
  assert.match(text, /Через 4 нед\.: открывали 1 из 2, записывали 1 из 2/);
  assert.doesNotMatch(text, /%/); // троих в проценты не переводим
});

test('соцсеть: закрытого не видит никто, открытый показывает только своё общее', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const told: string[] = [];
  const sent: { id: string; r: { hidden: boolean; times: number } }[] = [];
  const bot = {
    link: async (p: string) => `https://t.me/b?start=${p}`,
    social: async (tg: number, _: string, kind: string, name: string) => void told.push(`${tg} ${kind} ${name}`),
    report: async (id: string, r: { hidden: boolean; times: number }) => void sent.push({ id, r }),
  } as unknown as BotVoice;
  const config = { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production', ADMIN_TG_ID: 1 } as Config;
  const deps = { config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never, bot };
  const app = await buildApp(deps);
  t.after(() => app.close());
  const [a, b, c, d] = await db.insert(users).values([{ tgId: 8701, name: 'Аня' }, { tgId: 8702, name: 'Боря' }, { tgId: 8703, name: 'Вера' }, { tgId: 8704, name: 'Гоша' }]).returning();
  const call = (u: { id: string }, method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH', path: string, payload?: object) => app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(u.id, SECRET)}` }, payload });
  const status = async (...x: Parameters<typeof call>) => (await call(...x)).statusCode;

  const ws = await db.insert(works).values([
    { kind: 'film' as const, originalTitle: 'Открытый' }, { kind: 'film' as const, originalTitle: 'Тайный' }, { kind: 'film' as const, originalTitle: 'Недосмотренный' },
    { kind: 'book' as const, originalTitle: 'СвояКнига', addedBy: a!.id }, { kind: 'film' as const, originalTitle: 'Перенесённый' },
  ]).returning();
  const log = async (u: { id: string }, workId: string, more: object = {}) => (await call(u, 'POST', '/entries', { workId, watchedOn: '2026-12-01', rating: 4, ...more })).json().id as string;
  const open_ = await log(a!, ws[0]!.id, { review: { body: 'видно всем', spoiler: true } });
  await log(a!, ws[1]!.id, { hidden: true, review: { body: 'секрет' } });
  await log(a!, ws[2]!.id, { unfinishedAtMin: 20 });
  await log(a!, ws[3]!.id);
  await db.insert(entries).values({ userId: a!.id, workId: ws[4]!.id, source: 'import', watchedOn: '2025-01-01', rating2: 6 });
  await call(a!, 'PUT', '/me/favorites', { ids: [ws[0]!.id, ws[1]!.id] });

  // закрыт: ни по имени, ни в поиске, ни на карточке; писать другим тоже нельзя
  await call(a!, 'PUT', '/me/social', { handle: 'Anya_1' });
  assert.equal(await status(b!, 'GET', '/people/anya_1'), 404);
  assert.deepEqual((await call(b!, 'GET', '/people?q=anya')).json().items, []);
  assert.deepEqual((await call(b!, 'GET', `/works/${ws[0]!.id}/people`)).json(), { friends: [], reviews: [], lists: [] });
  for (const [h, code] of [['ab', 400], ['admin', 400], ['имя', 400], ['anya_1', 409]] as const) assert.equal(await status(b!, 'PUT', '/me/social', { handle: h }), code);
  assert.equal(await status(b!, 'PUT', '/me/social', { open: true }), 400); // без имени не открыть
  await call(a!, 'PUT', '/me/social', { open: true });
  assert.equal(await status(b!, 'PUT', '/people/anya_1/follow'), 403); // сам закрыт
  await call(b!, 'PUT', '/me/social', { handle: 'borya', open: true });
  await call(c!, 'PUT', '/me/social', { handle: 'vera', open: true });
  await call(d!, 'PUT', '/me/social', { handle: 'gosha', open: true });

  // подписка, лента, карточка
  assert.equal(await status(b!, 'PUT', '/people/borya/follow'), 400);
  assert.equal(await status(b!, 'PUT', '/people/anya_1/follow'), 200);
  await call(c!, 'PUT', '/people/anya_1/follow');
  assert.deepEqual(told, ['8701 follow Боря']); // пока не посмотрела, второй раз бот не пишет
  const feed = (await call(b!, 'GET', '/feed')).json();
  assert.deepEqual(feed.items.map((x: { title: string }) => x.title), ['Открытый']);
  const page = (await call(b!, 'GET', '/people/anya_1')).json();
  assert.deepEqual([page.films, page.reviews, page.followers, page.follow, page.favorites.length, page.scale[7]], [2, 1, 2, true, 1, 1]);
  const all = (await Promise.all(['', '/diary', '/reviews', '/films', '/followers', '/following'].map((x) => call(b!, 'GET', `/people/anya_1${x}`)))).map((r) => (assert.equal(r.statusCode, 200), r.body)).join() + JSON.stringify(feed);
  assert.doesNotMatch(all, /Тайный|секрет|Недосмотренный|СвояКнига|870\d|tgId|tg_id/);
  assert.match(all, /Перенесённый/); // в дневнике есть, в ленте нет
  const onCard = (await call(b!, 'GET', `/works/${ws[0]!.id}/people`)).json();
  assert.deepEqual([onCard.friends.length, onCard.reviews.length], [1, 1]);
  assert.deepEqual((await call(b!, 'GET', `/works/${ws[1]!.id}/people`)).json(), { friends: [], reviews: [], lists: [] });

  // рецензия задним числом: пишет только хозяин записи
  assert.equal(await status(b!, 'PUT', `/entries/${open_}/review`, { body: 'чужое' }), 404);
  await call(b!, 'DELETE', `/entries/${open_}/review`);
  assert.equal(await status(a!, 'PUT', `/entries/${open_}/review`, { body: 'видно всем, поправлено' }), 200);

  // лайки и ответы
  const review = onCard.reviews[0].review.id as string;
  await call(b!, 'PUT', `/reviews/${review}/like`);
  await call(b!, 'PUT', `/reviews/${review}/like`);
  const said = (await call(b!, 'POST', `/reviews/${review}/comments`, { body: 'согласен' })).json().id as string;
  const seen = (await call(c!, 'GET', `/reviews/${review}`)).json();
  assert.deepEqual([seen.card.review.likes, seen.card.review.comments, seen.comments[0].body, seen.comments[0].who.handle], [1, 1, 'согласен', 'borya']);
  assert.equal(await status(c!, 'DELETE', `/comments/${said}`), 404); // чужой ответ не убрать
  const notes = (await call(a!, 'GET', '/me/notices')).json().items;
  assert.deepEqual(notes.map((n: { kind: string }) => n.kind).sort(), ['comment', 'follow', 'follow', 'like']);
  assert.equal((await call(a!, 'GET', '/me/social')).json().unseen, 4);
  await call(a!, 'PUT', '/me/notices/seen');
  assert.equal((await call(a!, 'GET', '/me/social')).json().unseen, 0);
  const [secret] = (await db.execute<{ id: string }>(sql`select id from reviews where body = 'секрет'`)).rows;
  for (const [m, p] of [['GET', ''], ['PUT', '/like'], ['POST', '/comments']] as const) assert.equal(await status(b!, m, `/reviews/${secret!.id}${p}`, m === 'POST' ? { body: 'x' } : undefined), 404);

  // жалобы: три разных прячут, решает автор
  assert.equal(await status(a!, 'POST', '/people/reports', { type: 'review', id: review, reason: 'rude' }), 404); // на себя нельзя
  for (const u of [b!, b!, c!, d!]) assert.equal(await status(u, 'POST', '/people/reports', { type: 'review', id: review, reason: 'rude' }), 201);
  assert.deepEqual(sent.map((s) => [s.r.times, s.r.hidden]), [[1, false], [2, false], [3, true]]);
  assert.equal(await status(b!, 'GET', `/reviews/${review}`), 404);
  assert.equal((await call(a!, 'GET', `/reviews/${review}`)).json().card.review.removed, true);
  assert.equal(await decideReport(db, sent[0]!.id, 'keep', 1), 'Оставили');
  assert.equal(await status(b!, 'GET', `/reviews/${review}`), 200);

  // блокировка в обе стороны
  await call(a!, 'PUT', '/people/borya/block');
  assert.equal(await status(b!, 'GET', '/people/anya_1'), 404);
  assert.equal(await status(a!, 'GET', '/people/borya'), 404);
  assert.deepEqual((await call(b!, 'GET', '/feed')).json().items, []);
  assert.equal((await call(c!, 'GET', '/people/anya_1')).json().followers, 1);
  assert.equal((await call(a!, 'GET', `/reviews/${review}`)).json().comments.length, 0);
  await call(a!, 'DELETE', '/me/blocks/borya');
  assert.equal(await status(b!, 'GET', '/people/anya_1'), 200);

  // «только я» задним числом и закрытие профиля
  await call(a!, 'PATCH', `/entries/${open_}`, { hidden: true });
  assert.equal(await status(c!, 'GET', `/reviews/${review}`), 404);
  await call(a!, 'PUT', '/me/social', { open: false });
  assert.equal(await status(c!, 'GET', '/people/anya_1'), 404);
  await call(a!, 'PUT', '/me/social', { open: true });

  // автор закрыл профиль по жалобе
  await call(c!, 'POST', '/people/reports', { type: 'user', id: 'anya_1', reason: 'spam' });
  await decideReport(db, sent.at(-1)!.id, 'mute', 1);
  assert.equal(await status(c!, 'GET', '/people/anya_1'), 404);
  assert.equal(await status(a!, 'PUT', '/people/vera/follow'), 403);
  assert.equal(await status(a!, 'PUT', '/me/social', { open: true }), 403);

  // удалился совсем: жалобы и ответы уходят вместе с ним
  await db.delete(users).where(eq(users.id, b!.id));
  // жалобы разбирать некому: открыть профиль нельзя
  const noAdmin = await buildApp({ ...deps, config: { ...config, ADMIN_TG_ID: undefined } });
  t.after(() => noAdmin.close());
  const r = await noAdmin.inject({ method: 'PUT', url: '/v1/me/social', headers: { authorization: `Bearer ${issueSession(c!.id, SECRET)}` }, payload: { open: true } });
  assert.equal(r.statusCode, 503);
});

test('профиль открыт с первого входа, закрытый сам остаётся закрытым; списки', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const BOT = '1:test';
  const sent: { id: string; hidden: boolean }[] = [];
  const bot = { link: async (p: string) => `https://t.me/b?start=${p}`, social: async () => {}, report: async (id: string, r: { hidden: boolean }) => void sent.push({ id, hidden: r.hidden }) } as unknown as BotVoice;
  const deps = { config: { ACCESS: 'all', BOT_TOKEN: BOT, ADMIN_TG_ID: 1, SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never, bot };
  const app = await buildApp(deps);
  t.after(() => app.close());
  const enter = async (id: number, first_name: string, on = app) => {
    const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name, last_name: 'Фамильева', username: 'tg_secret', photo_url: 'https://t.me/i/1.jpg' }) });
    p.set('hash', signInitData(p, BOT));
    const r = (await on.inject({ method: 'POST', url: '/v1/auth/telegram', payload: { initData: p.toString() } })).json();
    const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', path: string, payload?: object) => {
      const x = await on.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${r.token}` }, payload });
      return { code: x.statusCode, body: x.body, json: x.json() };
    };
    return { ...(r.user as { id: string; opened: boolean }), call };
  };

  // ── профиль ──
  const a = await enter(8901, 'Жанна');
  const twin = await enter(8902, 'Жанна');
  const me = (await a.call('GET', '/me/social')).json;
  assert.deepEqual([a.opened, me.open, me.handle, me.showPhoto, me.name], [true, true, 'zhanna', true, 'Жанна']);
  const other = (await twin.call('GET', '/me/social')).json;
  assert.match(other.handle, /^zhanna_\d+$/);
  const seen = await twin.call('GET', '/people/zhanna');
  assert.equal(seen.code, 200);
  assert.doesNotMatch(seen.body, /Фамильева|tg_secret|8901/);
  await a.call('PUT', '/me/social', { open: false });
  assert.equal((await enter(8901, 'Жанна')).opened, false); // закрыл сам: вход не открывает
  assert.equal((await twin.call('GET', '/people/zhanna')).code, 404);

  const noAdmin = await buildApp({ ...deps, config: { ...deps.config, ADMIN_TG_ID: undefined } });
  t.after(() => noAdmin.close());
  assert.equal((await enter(8903, 'Глеб', noAdmin)).opened, false); // жалобы разбирать некому

  // пришли раньше: открываем всех разом, кроме закрывшихся, удалившихся и закрытых автором
  const [old, gone, muted] = await db.insert(users).values([{ tgId: 8904, name: '😀 Иванов' }, { tgId: 8905, name: 'Ушёл', deletedAt: new Date() }, { tgId: 8906, name: 'Грубый', mutedAt: new Date() }]).returning();
  assert.ok((await openEveryone(db)) >= 2);
  assert.equal(await openEveryone(db), 0);
  const state = async (id: string) => (await db.query.users.findFirst({ where: eq(users.id, id) }))!;
  const o = await state(old!.id);
  assert.match(o.handle!, /^kino/);
  assert.deepEqual([!!o.openedAt, o.showPhoto], [true, false]);
  for (const id of [gone!.id, muted!.id, a.id]) assert.equal((await state(id)).openedAt, null);

  // ── списки ──
  await a.call('PUT', '/me/social', { open: true });
  const b = twin;
  const c = await enter(8907, 'Вера');
  const ws = await db.insert(works).values([
    { kind: 'film' as const, originalTitle: 'Первый' }, { kind: 'film' as const, originalTitle: 'Второй' }, { kind: 'film' as const, originalTitle: 'Третий' },
    { kind: 'book' as const, originalTitle: 'СвояКнига', addedBy: a.id },
  ]).returning();
  const [x, y, z, mine] = ws.map((w) => w.id) as [string, string, string, string];
  assert.equal((await a.call('POST', '/me/lists', { title: '  ' })).code, 400);
  const id = (await a.call('POST', '/me/lists', { title: 'Лучшее', note: 'о чём', ranked: true, workId: x })).json.id as string;
  for (const w of [y, z, mine, y]) assert.equal((await a.call('PUT', `/lists/${id}/items/${w}`)).code, 200);
  await b.call('POST', '/entries', { workId: y, rating: 4, watchedOn: '2026-12-01' });
  const titles = async (who: typeof a) => (await who.call('GET', `/lists/${id}`)).json.items.map((i: { title: string }) => i.title);
  assert.deepEqual(await titles(a), ['Первый', 'Второй', 'Третий', 'СвояКнига']);
  const forB = (await b.call('GET', `/lists/${id}`)).json;
  assert.deepEqual([forB.mine, forB.who.handle, forB.items.map((i: { title: string; seen: boolean; rating: number | null }) => [i.title, i.seen, i.rating])], [false, 'zhanna', [['Первый', false, null], ['Второй', true, 4], ['Третий', false, null]]]);
  assert.equal((await b.call('GET', '/people/zhanna')).json.lists, 1);
  assert.deepEqual((await b.call('GET', '/people/zhanna/lists')).json.items.map((l: { count: number }) => l.count), [3]);
  assert.deepEqual((await b.call('GET', `/works/${x}/people`)).json.lists.map((l: { id: string }) => l.id), [id]);
  assert.deepEqual((await a.call('GET', `/me/lists?work=${x}`)).json.items.map((l: { has: boolean }) => l.has), [true]);
  assert.equal((await a.call('GET', `/lists/${id}/link`)).json.link, `https://t.me/b?start=l_${id}`);

  // порядок: добавленное тем временем с другого телефона остаётся и уходит в конец
  assert.equal((await a.call('PUT', `/lists/${id}/order`, { ids: [z, x], removed: [mine] })).code, 200);
  assert.deepEqual(await titles(a), ['Третий', 'Первый', 'Второй']);

  // чужой список не тронуть, чужую книгу в свой не положить
  for (const [m, p, d] of [['PATCH', '', { title: 'x' }], ['DELETE', ''], ['POST', '/restore'], ['PUT', `/items/${x}`], ['DELETE', `/items/${x}`], ['PUT', '/order', { ids: [] }]] as const) assert.equal((await b.call(m, `/lists/${id}${p}`, d)).code, 404, m + p);
  const bs = (await b.call('POST', '/me/lists', { title: 'Мой', hidden: true, workId: x })).json.id as string;
  assert.equal((await b.call('PUT', `/lists/${bs}/items/${mine}`)).code, 404);

  // «Только я»: ни по ссылке, ни в профиле, ни на карточке
  assert.equal((await a.call('GET', `/lists/${bs}`)).code, 404);
  assert.equal((await b.call('GET', `/lists/${bs}/link`)).code, 403);
  assert.deepEqual((await a.call('GET', `/people/${other.handle}/lists`)).json.items, []);
  assert.deepEqual((await a.call('GET', `/works/${x}/people`)).json.lists, []);
  // системный список любимых через эти адреса не открыть
  await a.call('PUT', '/me/favorites', { ids: [x] });
  const [fav] = (await db.execute<{ id: string }>(sql`select id from lists where owner_id = ${a.id} and kind <> 'own'`)).rows;
  if (fav) for (const who of [a, b]) assert.equal((await who.call('GET', `/lists/${fav.id}`)).code, 404);

  // удалил и вернул
  await a.call('DELETE', `/lists/${id}`);
  assert.equal((await b.call('GET', `/lists/${id}`)).code, 404);
  assert.deepEqual((await a.call('GET', '/me/lists')).json.items, []);
  assert.deepEqual((await b.call('GET', '/me/trash')).json.items, []);
  assert.deepEqual((await a.call('GET', '/me/trash')).json.items.map((x: { id: string; kind: string }) => [x.id, x.kind]), [[id, 'list']]);
  await a.call('POST', `/lists/${id}/restore`);
  assert.equal((await b.call('GET', `/lists/${id}`)).code, 200);

  // три жалобы прячут от других, автор возвращает
  const d = await enter(8908, 'Дина');
  for (const who of [b, c, d]) assert.equal((await who.call('POST', '/people/reports', { type: 'list', id, reason: 'rude' })).code, 201);
  assert.equal(sent.at(-1)!.hidden, true);
  assert.equal((await b.call('GET', `/lists/${id}`)).code, 404);
  assert.equal((await a.call('GET', `/lists/${id}`)).json.removed, true);
  await decideReport(db, sent.at(-1)!.id, 'keep', 1);
  assert.equal((await b.call('GET', `/lists/${id}`)).code, 200);

  await a.call('PUT', `/people/${other.handle}/block`);
  assert.equal((await b.call('GET', `/lists/${id}`)).code, 404);
  await a.call('PUT', '/me/social', { open: false });
  assert.equal((await c.call('GET', `/lists/${id}`)).code, 404);
});

test('близость вкуса: от двадцати общих фильмов', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const [a, near, far, few] = await db.insert(users).values(['a', 'near', 'far', 'few'].map((h, i) => ({ tgId: 8800 + i, name: h, handle: `m_${h}`, openedAt: new Date() }))).returning();
  const ws = await db.insert(works).values(Array.from({ length: 40 }, (_, i) => ({ kind: 'film' as const, originalTitle: `М${i}` }))).returning();
  const r = (i: number) => 1 + (i % 10);
  await db.insert(entries).values(ws.flatMap((w, i) => [
    { userId: a!.id, workId: w.id, rating2: r(i) }, { userId: near!.id, workId: w.id, rating2: r(i) }, { userId: far!.id, workId: w.id, rating2: 11 - r(i) },
    ...(i < 19 ? [{ userId: few!.id, workId: w.id, rating2: r(i) }] : []),
  ]));
  const get = async (p: string) => (await app.inject({ url: `/v1${p}`, headers: { authorization: `Bearer ${issueSession(a!.id, SECRET)}` } })).json();
  const [n, f, w] = [await get('/people/m_near'), await get('/people/m_far'), await get('/people/m_few')];
  assert.ok(n.match.percent > 90 && f.match.percent < 45, `${n.match.percent} ${f.match.percent}`);
  assert.equal(n.match.loved.length, 3);
  assert.ok(f.match.dispute && !n.match.dispute);
  assert.deepEqual([w.match.percent, w.match.common], [null, 19]);
  assert.equal((await get('/people')).items.filter((x: { handle: string }) => x.handle.startsWith('m_'))[0].handle, 'm_near');
});

test('бот пишет сам: сводка раз в месяц, забытая книга один раз, выключенным молчит', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  // чужие тесты оставили людей в той же базе: смотрим только на своих
  const got: [number, string, string][] = [];
  const bot = { remind: async (tg: number, text: string, start: string) => {
    if (tg === 9303) throw new Error('не дошло');
    if (tg > 9300 && tg < 9310) got.push([tg, text, start]);
  } };
  const [a, off, , idle] = await db.insert(users).values([
    { tgId: 9301, name: 'А' }, { tgId: 9302, name: 'Б', notificationGroups: { social: true, events: true, people: true, works: false } }, { tgId: 9303, name: 'В' }, { tgId: 9304, name: 'Г' },
  ]).returning();
  const [film, book, old] = await db.insert(works).values([{ kind: 'film', originalTitle: 'Ф' }, { kind: 'book', originalTitle: 'Лавр', pages: 440 }, { kind: 'book', originalTitle: 'Древняя', pages: 100 }]).returning();
  const day = (iso: string) => new Date(iso);
  for (const u of [a!, off!]) {
    await db.insert(entries).values([{ userId: u.id, workId: film!.id, watchedOn: '2030-02-10' }, { userId: u.id, workId: film!.id, watchedOn: '2030-02-20', rewatch: true }, { userId: u.id, workId: film!.id, watchedOn: '2030-01-31' }]);
    await db.insert(userWorks).values([
      { userId: u.id, workId: book!.id, status: 'in_progress', progress: 120, updatedAt: day('2030-02-15T10:00:00Z') },
      { userId: u.id, workId: old!.id, status: 'in_progress', updatedAt: day('2029-06-01T10:00:00Z') },
    ]);
    await db.insert(progressEvents).values([{ userId: u.id, workId: book!.id, amount: 100, at: day('2030-02-15T10:00:00Z') }, { userId: u.id, workId: book!.id, amount: 20, at: day('2030-01-31T18:00:00Z') }]);
  }
  await db.insert(userWorks).values({ userId: idle!.id, workId: book!.id, status: 'want', updatedAt: day('2030-02-01T10:00:00Z') });

  await remind(db, bot, Date.parse('2030-03-01T23:10:00Z')); // ночь
  assert.deepEqual(got, []);
  await remind(db, bot, Date.parse('2030-03-01T13:05:00Z'));
  await remind(db, bot, Date.parse('2030-03-02T13:05:00Z')); // повтора нет
  assert.deepEqual(got.splice(0), [[9301, 'В феврале у тебя 1 фильм и 100 страниц', 'diary']]);

  await remind(db, bot, Date.parse('2030-03-10T13:05:00Z'));
  await remind(db, bot, Date.parse('2030-03-11T13:05:00Z'));
  await remind(db, bot, Date.parse('2030-04-20T13:05:00Z')); // та же остановка: второй раз не зовём
  assert.equal(got.length, 1);
  assert.match(got[0]![1], /«Лавр» ждёт на странице 120/);
  assert.equal(got[0]![2], `book_${book!.id}`);

  // выключатель в настройках не трогает соседний
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: {} as never, tmdb: {} as never, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const headers = { authorization: `Bearer ${issueSession(a!.id, SECRET)}` };
  const save = async (payload: object) => (await app.inject({ method: 'PUT', url: '/v1/me/social', headers, payload })).json();
  assert.deepEqual((({ notify, remind }) => [notify, remind])(await save({ remind: false })), [true, false]);
  assert.deepEqual((({ notify, remind }) => [notify, remind])(await save({ notify: false })), [false, false]);
});

test('картинка для истории: по номеру без входа, новая заменяет прежнюю, через сутки её нет', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const app = await buildApp({
    config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: {} as never, tmdb: {} as never, books: {} as never, ai: {} as never,
    bot: { link: async (p: string) => `https://t.me/b?start=${p}` } as unknown as BotVoice,
  });
  t.after(() => app.close());
  const [u] = await db.insert(users).values([{ tgId: 9401, name: 'Я' }]).returning();
  const put = async (bytes: number[], auth = true) => {
    const body = new FormData();
    body.append('file', new Blob([Buffer.from(bytes)], { type: 'image/jpeg' }), 'y.jpg');
    const q = new Request('http://x', { method: 'POST', body });
    return app.inject({ method: 'POST', url: '/v1/me/story?kind=quiz', headers: { ...(auth ? { authorization: `Bearer ${issueSession(u!.id, SECRET)}` } : {}), 'content-type': q.headers.get('content-type')! }, payload: Buffer.from(await q.arrayBuffer()) });
  };
  const first = (await put([0xff, 0xd8, 0xff, 1])).json();
  assert.equal(first.link, 'https://t.me/b?start=quiz');
  const pic = await app.inject({ url: first.path });
  assert.deepEqual([pic.statusCode, pic.headers['content-type'], [...pic.rawPayload]], [200, 'image/jpeg', [0xff, 0xd8, 0xff, 1]]);
  const second = (await put([0xff, 0xd8, 0xff, 2])).json();
  assert.equal((await app.inject({ url: first.path })).statusCode, 404);
  assert.equal((await put([1, 2, 3])).statusCode, 400);
  assert.equal((await put([0xff, 0xd8, 0xff], false)).statusCode, 401);
  assert.equal((await app.inject({ url: '/v1/stories/1.jpg' })).statusCode, 404);
  await db.update(storyPictures).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) }).where(eq(storyPictures.userId, u!.id));
  assert.equal((await app.inject({ url: second.path })).statusCode, 404);
  await dropOldStories(db);
  assert.equal(await db.$count(storyPictures, eq(storyPictures.userId, u!.id)), 0);
});

test('книга и фильм по ней: своя оценка, одна карточка, сбой не ломает и не запоминается', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const books = createBooks('k', (async (u: URL) => (u.host.includes('google')
    ? Response.json({ items: [{ id: 'gZeroK', volumeInfo: { title: 'Нулевая книга', authors: ['Пётр Нулёв'], imageLinks: { thumbnail: 'https://books.google.com/z' } } }] })
    : Response.json(u.host.includes('fantlab') ? [] : { docs: [] }))) as typeof fetch);
  let down = true;
  const asked: string[] = [];
  const wiki = {
    booksOf: async (id: number) => {
      asked.push(`film ${id}`);
      if (down) throw new Error('Wikidata ответила 429');
      return [{ ru: 'Нулевая книга', en: 'Zero book', authorsRu: ['Пётр Нулёв'], authorsEn: ['Peter Nulyov'], year: 1970, openlibrary: null }];
    },
    filmsOf: async () => (asked.push('book'), [997001, 997002]),
  };
  const tmdb = { movie: async (id: number) => ({ id, title: `Фильм ${id}`, release_date: id === 997001 ? '1980-01-01' : '2020-01-01', poster_path: '/p.jpg' }) };
  const faults: string[] = [];
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: tmdb as never, books, wiki, ai: {} as never, fault: async (f) => void faults.push(f.where) });
  t.after(() => app.close());
  const [a, b] = await db.insert(users).values([{ tgId: 9771, name: 'А' }, { tgId: 9772, name: 'Б' }]).returning();
  const call = async (who: string, method: 'GET' | 'POST', path: string, payload?: object) =>
    (await app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(who, SECRET)}` }, payload })).json();
  const [film] = await db.insert(works).values({ kind: 'film', originalTitle: 'Zero', tmdbId: 997001 }).returning();

  assert.deepEqual(await call(a!.id, 'GET', `/works/${film!.id}/adapted`), { books: [], films: [] });
  assert.deepEqual(faults, ['adapted']);
  down = false;
  // книги у нас ещё нет: показываем с обложкой и номером, по которому её завести
  let r = await call(a!.id, 'GET', `/works/${film!.id}/adapted`);
  assert.deepEqual([r.books[0].id, r.books[0].title, r.books[0].author, r.books[0].refs, r.books[0].poster], [null, 'Нулевая книга', 'Пётр Нулёв', { google: 'gZeroK' }, 'https://books.google.com/z']);

  const [book] = await db.insert(works).values({ kind: 'book', originalTitle: 'Нулевая книга', directors: ['Пётр Нулёв'], googleBooksId: 'gZeroK' }).returning();
  await call(a!.id, 'POST', '/entries', { workId: book!.id, rating: 4.5, watchedOn: null });
  await call(a!.id, 'POST', '/entries', { workId: film!.id, rating: 3, watchedOn: null });
  r = await call(a!.id, 'GET', `/works/${film!.id}/adapted`);
  assert.deepEqual([r.books[0].id, r.books[0].rating, r.books[0].status], [book!.id, 4.5, 'done']);
  assert.equal((await call(b!.id, 'GET', `/works/${film!.id}/adapted`)).books[0].rating, null); // чужой оценки не видно
  r = await call(a!.id, 'GET', `/works/${book!.id}/adapted`);
  assert.deepEqual(r.films.map((f: { tmdbId: number; seen: boolean; rating: number | null }) => [f.tmdbId, f.seen, f.rating]), [[997002, false, null], [997001, true, 3]]);
  await call(a!.id, 'GET', `/works/${book!.id}/adapted`);
  assert.deepEqual(asked, ['film 997001', 'film 997001', 'book']); // Wikidata спрашиваем один раз, неудачу не запоминаем

  // свою книгу видит только хозяин, и её название наружу не уходит
  const [own] = await db.insert(works).values({ kind: 'book', originalTitle: 'Дневник', addedBy: a!.id }).returning();
  assert.deepEqual(await call(a!.id, 'GET', `/works/${own!.id}/adapted`), { books: [], films: [] });
  assert.equal((await call(b!.id, 'GET', `/works/${own!.id}/adapted`)).error, 'work');
  assert.equal(asked.length, 3);
});

test('сериалы: полка, отметки, «Вернуть», чужого не видно', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const day = (shift: number) => new Date(Date.now() + 5 * 3_600_000 + shift * 86_400_000).toISOString().slice(0, 10);
  const tvId = Math.floor(Math.random() * 1e9);
  let status = 'Returning Series';
  const tmdb = {
    tv: async () => ({ name: 'Сериал', original_name: 'Show', first_air_date: '2020-01-01', status, seasons: [{ season_number: 0 }, { season_number: 1 }, { season_number: 2 }], created_by: [{ name: 'Автор' }] }),
    seasons: async (_: number, n: number[], lang = 'ru') => n.map((s) => ({ season_number: s, episodes: [1, 2, 3].map((e) => ({ episode_number: e, name: `${lang.startsWith('en') ? 'Episode' : 'Серия'} ${s}.${e}`, air_date: s === 2 && e === 3 ? day(7) : '2020-01-01', runtime: 40 })) })),
    searchTv: async () => [{ id: '77', title: 'Другой', originalTitle: 'Other', year: 2021, posterPath: null }],
    searchMovie: async () => assert.fail('в сериалах фильмы не ищем'),
  } as unknown as TmdbClient;
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/app/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const [me, other] = await db.insert(users).values([{ tgId: Date.now() + 40, name: 'Я' }, { tgId: Date.now() + 41, name: 'Другой' }]).returning();
  const call = async (method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, payload?: object, who = me!.id, lang = 'ru') => {
    const r = await app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(who, SECRET)}`, 'x-lang': lang }, ...(payload ? { payload } : {}) });
    return { code: r.statusCode, body: r.json() };
  };
  const { id } = (await call('POST', `/series/tmdb/${tvId}`)).body;
  assert.equal((await call('POST', `/series/tmdb/${tvId}`)).body.id, id);
  assert.equal((await call('GET', '/search?q=другой&kind=series')).body.external[0].title, 'Другой');

  let s = (await call('GET', `/works/${id}/episodes`)).body;
  assert.deepEqual(s.seasons.map((x: { number: number; episodes: unknown[] }) => [x.number, x.episodes.length]), [[1, 3], [2, 3]]); // нулевого сезона нет
  assert.deepEqual([s.status, s.left], [null, { episodes: 5, minutes: 200 }]);
  assert.equal((await call('GET', `/works/${id}/episodes`, undefined, me!.id, 'en')).body.seasons[0].episodes[0].title, 'Episode 1.1');
  const ids = s.seasons.flatMap((x: { episodes: { id: string }[] }) => x.episodes.map((e) => e.id)) as string[];

  await call('PUT', `/me/want/${id}`);
  let r = (await call('PUT', `/works/${id}/episodes`, { mark: [{ id: ids[0], on: day(0) }] })).body;
  assert.deepEqual([r.series.status, r.series.next, r.undo], ['in_progress', ids[1], { mark: [], clear: [ids[0]], status: 'want' }]);
  r = (await call('PUT', `/works/${id}/episodes`, r.undo)).body;
  assert.deepEqual([r.series.status, r.series.next], ['want', ids[0]]);

  await call('PUT', `/works/${id}/episodes`, { mark: [{ id: ids[0], on: day(0) }, { id: ids[1], on: day(0) }] });
  assert.equal((await call('PUT', `/works/${id}/episodes/${ids[0]}/rating`, { rating: 4.5 })).code, 200);
  assert.equal((await call('PUT', `/works/${id}/episodes/${ids[4]}/rating`, { rating: 4.5 })).code, 404);
  assert.equal((await call('PUT', `/works/${id}/seasons/1/rating`, { rating: 5 })).code, 200);
  assert.equal((await call('PUT', `/works/${id}/seasons/9/rating`, { rating: 5 })).code, 404);
  // оценку сериала ставят и посреди сезона: из «Дальше смотреть» он не уходит
  const rated = (await call('POST', '/entries', { workId: id, watchedOn: null, rating: 4 })).body;
  assert.equal((await call('GET', '/me/series')).body.items[0].status, 'in_progress');
  await call('DELETE', `/entries/${rated.id}`);
  assert.equal((await call('GET', '/me/series')).body.items[0].status, 'in_progress');

  // снял оценённую: «Вернуть» приносит и день, и оценку
  r = (await call('PUT', `/works/${id}/episodes`, { clear: [ids[0]] })).body;
  assert.deepEqual(r.undo.mark, [{ id: ids[0], on: day(0), rating: 4.5 }]);
  s = (await call('PUT', `/works/${id}/episodes`, r.undo)).body.series;
  assert.deepEqual([s.seasons[0].episodes[0].rating, s.seasons[0].episodes[0].on, s.seasons[0].rating], [4.5, day(0), 5]);

  // всё вышедшее разом: невышедшая не отмечается, в дневник пачка не идёт
  s = (await call('PUT', `/works/${id}/episodes`, { mark: ids.map((x) => ({ id: x })) })).body.series;
  assert.deepEqual([s.status, s.next, s.soon, s.left.episodes], ['waiting', null, ids[5], 0]);
  const days = (await call('GET', `/me/series/days?year=${day(0).slice(0, 4)}`)).body.items;
  assert.deepEqual(days.map((d: { n: number; first: number[]; last: number[] }) => [d.n, d.first, d.last]), [[2, [1, 1], [1, 2]]]);
  const shelf = (await call('GET', '/me/series')).body.items;
  assert.deepEqual([shelf[0].soon.airDate, shelf[0].seen, shelf[0].aired], [day(7), 5, 5]);

  // другой человек: своя чистая полка, фильмом сериал не считается
  assert.deepEqual((await call('GET', '/me/series', undefined, other!.id)).body.items, []);
  assert.equal((await call('GET', `/works/${id}/episodes`, undefined, other!.id)).body.seasons[0].episodes[0].seen, false);
  assert.deepEqual((await call('GET', `/me/series/days?year=${day(0).slice(0, 4)}`, undefined, other!.id)).body.items, []);
  assert.equal((await call('GET', '/me/profile')).body.counts.films, 0);

  // записал целиком, не отмечая серий: досмотрел; удалил запись: снова «Хочу»
  const e = (await call('POST', '/entries', { workId: id, rating: 5 }, other!.id)).body;
  assert.equal((await call('GET', '/me/series', undefined, other!.id)).body.items[0].status, 'done');
  await call('DELETE', `/entries/${e.id}`, undefined, other!.id);
  assert.equal((await call('GET', '/me/series', undefined, other!.id)).body.items[0].status, 'want');
  assert.equal((await call('PUT', `/works/${id}/watching`, { status: 'paused' })).body.status, 'paused');
});

test('карта стран: только свои фильмы, страна без данных отдельно, по стране открываются фильмы', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: {} as never, tmdb: {} as never, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const [a, b] = await db.insert(users).values([{ tgId: 9601, name: 'А' }, { tgId: 9602, name: 'Б' }]).returning();
  const get = (u: { id: string }, path: string) => app.inject({ url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(u.id, SECRET)}` } });
  const [two, one, none, book, alien] = await db.insert(works).values([
    { kind: 'film', originalTitle: 'Двух стран', countries: ['UZ', 'FR'] }, { kind: 'film', originalTitle: 'Одной', countries: ['UZ'] },
    { kind: 'film', originalTitle: 'Неизвестно' }, { kind: 'book', originalTitle: 'Книга', countries: ['DE'] }, { kind: 'film', originalTitle: 'Чужой', countries: ['JP'] },
  ]).returning();
  await db.insert(entries).values([
    { userId: a!.id, workId: two!.id }, { userId: a!.id, workId: two!.id }, { userId: a!.id, workId: one!.id }, { userId: a!.id, workId: none!.id }, { userId: a!.id, workId: book!.id },
    { userId: b!.id, workId: alien!.id },
  ]);
  assert.deepEqual((await get(a!, '/me/countries')).json(), { items: [{ code: 'UZ', n: 2 }, { code: 'FR', n: 1 }], unknown: 1 });
  assert.deepEqual((await get(b!, '/me/countries')).json(), { items: [{ code: 'JP', n: 1 }], unknown: 0 });
  assert.deepEqual((await get(a!, '/me/films?country=FR')).json().items.map((w: { id: string }) => w.id), [two!.id]);
  assert.equal((await get(a!, '/me/films?country=fra')).statusCode, 400);
});

test('склейка: ход, чужой не видит, человек до трёх раз, подсказка, конец', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const base = Math.floor(Math.random() * 1e8) * 10;
  // нечётные и чётные связаны одним режиссёром, у последнего общих нет
  const tmdb = {
    movie: async (id: number, lang: string) => ({ title: `${lang.slice(0, 2)}${id - base}`, release_date: '2001-01-01', poster_path: null, credits: { cast: [], crew: id - base === 9 ? [{ id: base + 2, name: 'Один', job: 'Director' }] : [{ id: base + 1, name: 'Режиссёр', job: 'Director' }] } }),
    person: async () => ({ name: 'Режиссёр', movie_credits: { crew: [1, 5, 9].map((n) => ({ id: base + n, title: `ф${n}`, job: 'Director' })) } }),
  } as unknown as TmdbClient;
  const said: string[] = [];
  const bot = { link: async (p: string) => `https://t.me/x?start=${p}`, people: async (_: number, __: string, kind: string) => void said.push(kind) } as never;
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb, books: {} as never, ai: {} as never, bot });
  t.after(() => app.close());
  const people = await db.insert(users).values([1, 2, 3].map((n) => ({ tgId: Date.now() + 50 + n, name: `Человек ${n}` }))).returning();
  const call = async (who: number, method: 'GET' | 'POST', path: string, payload?: object) => {
    const r = await app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(people[who]!.id, SECRET)}` }, ...(payload ? { payload } : {}) });
    return { code: r.statusCode, body: r.json() };
  };
  const g = (await call(0, 'POST', '/splices', { film: base })).body;
  assert.deepEqual([g.state, g.link], ['waiting', `https://t.me/x?start=splice_${g.code}`]);
  assert.equal((await call(1, 'GET', `/splices/${g.code}`)).body.state, 'invited');
  assert.equal((await call(1, 'POST', `/splices/${g.code}/moves`, { film: base + 1 })).code, 409); // ещё не согласился
  assert.deepEqual([(await call(1, 'POST', `/splices/${g.code}/join`)).body.myTurn, said], [true, ['spliceJoined']]);
  assert.equal((await call(2, 'GET', `/splices/${g.code}`)).code, 403);
  assert.equal((await call(2, 'POST', `/splices/${g.code}/end`)).code, 403);
  assert.deepEqual((await call(2, 'GET', '/splices')).body.items, []);
  assert.equal((await call(0, 'POST', `/splices/${g.code}/moves`, { film: base + 1 })).body.error, 'not-turn');
  assert.equal((await call(1, 'POST', `/splices/${g.code}/moves`, { film: base + 9 })).body.error, 'none');
  assert.equal((await call(1, 'POST', `/splices/${g.code}/moves`, { film: base })).body.error, 'again');

  assert.equal((await call(1, 'POST', `/splices/${g.code}/hint`)).body.error, 'no-hint'); // дневник пустой, подсказка цела
  const [w] = await db.insert(works).values({ kind: 'film', originalTitle: 'x', tmdbId: base + 5 }).returning();
  await db.insert(entries).values({ userId: people[1]!.id, workId: w!.id });
  assert.deepEqual((await call(1, 'POST', `/splices/${g.code}/hint`)).body.hinted.map((f: { title: string }) => f.title), ['ru5']);
  assert.equal((await call(0, 'GET', `/splices/${g.code}`)).body.hinted, null);

  let v = (await call(1, 'POST', `/splices/${g.code}/moves`, { film: base + 5 })).body;
  assert.deepEqual([v.myTurn, v.moves[1].via, v.moves[1].seen], [false, { name: 'Режиссёр', job: 'director', times: 1 }, true]);
  await call(0, 'POST', `/splices/${g.code}/moves`, { film: base + 2 });
  await call(1, 'POST', `/splices/${g.code}/moves`, { film: base + 3 });
  assert.equal((await call(0, 'POST', `/splices/${g.code}/moves`, { film: base + 4 })).body.error, 'used');
  assert.equal((await call(1, 'GET', '/splices')).body.items[0].turn, false);
  await call(0, 'POST', `/splices/${g.code}/end`);
  v = (await call(1, 'GET', `/splices/${g.code}`)).body;
  assert.deepEqual([v.state, v.closed, v.moves.length], ['done', 'end', 4]);

  // три дня тишины закрывают партию сами; позвать сразу можно только взаимного подписчика
  const h = (await call(0, 'POST', '/splices', { film: base })).body.code;
  await call(1, 'POST', `/splices/${h}/join`);
  await db.execute(sql`update splices set moved_at = now() - interval '4 days' where code = ${h}`);
  assert.equal((await call(1, 'GET', `/splices/${h}`)).body.closed, 'quiet');
  assert.equal((await call(0, 'POST', '/splices', { film: base, handle: 'nobody1' })).code, 404);
});

test('показы и клубы: создают организаторы, кто идёт видно после своего «Иду», голос один', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const asked: { kind: string; id: string; at: Date }[] = [];
  const said: string[] = [];
  const bot = { ask: async (kind: string, id: string, at: Date) => void asked.push({ kind, id, at }), people: async (_: number, __: string, kind: string) => void said.push(kind) } as never;
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production', ADMIN_TG_ID: 1 } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never, bot });
  t.after(() => app.close());
  const n = Date.now() + 100;
  const p = await db.insert(users).values([1, 2, 3].map((i) => ({ tgId: n + i, name: `Имя${i}`, handle: `ev${(n + i).toString(36)}`, openedAt: i === 3 ? null : new Date() }))).returning();
  const call = async (who: number, method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, payload?: object) => {
    const r = await app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(p[who]!.id, SECRET)}` }, ...(payload ? { payload } : {}) });
    return { code: r.statusCode, body: r.json() };
  };
  const films = await db.insert(works).values([1, 2, 3].map((i) => ({ kind: 'film' as const, originalTitle: `К${i}` }))).returning();
  const show = { title: 'Показ', place: 'Ильхом', startsAt: new Date(Date.now() + 86_400_000).toISOString(), url: 'https://t.me/x', workId: films[0]!.id };
  assert.equal((await call(0, 'POST', '/events', show)).code, 403);
  assert.equal((await call(0, 'POST', '/clubs', { name: 'Клуб' })).code, 403);
  assert.equal((await call(0, 'POST', '/me/organizer', { about: 'Провожу показы в Ильхоме' })).body.asked, 'pending');
  assert.equal((await call(0, 'POST', '/me/organizer', { about: 'Провожу показы в Ильхоме' })).code, 409);
  assert.equal((await decideEntry(db, 'org', p[0]!.id, 'старая', true, 1)).tell, null);
  assert.equal((await decideEntry(db, 'org', p[0]!.id, stamp(asked[0]!.at), true, 1)).said, 'Пустили');

  const club = (await call(0, 'POST', '/clubs', { name: 'Клуб', chatUrl: 'https://t.me/club' })).body.id;
  assert.equal((await call(0, 'POST', '/clubs', { name: 'Клуб', chatUrl: 'https://evil.com' })).code, 400);
  assert.equal((await call(0, 'POST', '/events', { ...show, url: 'javascript:alert(1)' })).code, 400);
  const ev = (await call(0, 'POST', '/events', { ...show, clubId: club })).body;
  assert.deepEqual([ev.mine, ev.club, ev.film], [true, 'Клуб', 'К1']);
  assert.equal((await call(1, 'PUT', `/events/${ev.id}`, show)).code, 403);
  assert.equal((await call(1, 'DELETE', `/events/${ev.id}`)).code, 403);

  await call(0, 'PUT', `/events/${ev.id}/rsvp`, { status: 'going' });
  await call(2, 'PUT', `/events/${ev.id}/rsvp`, { status: 'going' });
  assert.deepEqual([(await call(1, 'GET', `/events/${ev.id}`)).body.people, (await call(1, 'GET', `/events/${ev.id}`)).body.going], [[], 2]);
  await call(1, 'PUT', `/events/${ev.id}/rsvp`, { status: 'want' });
  assert.deepEqual((await call(1, 'GET', `/events/${ev.id}`)).body.people, []);
  await call(1, 'PUT', `/events/${ev.id}/rsvp`, { status: 'going' });
  assert.deepEqual((await call(1, 'GET', `/events/${ev.id}`)).body.people.map((x: { name: string }) => x.name), ['Имя1']); // у третьего профиль закрыт
  assert.equal((await call(1, 'PUT', `/events/${ev.id}/rsvp`, { status: 'attended' })).code, 409);

  assert.equal((await call(1, 'POST', `/clubs/${club}/polls`, { works: films.map((f) => f.id), days: 3 })).code, 403);
  await call(1, 'PUT', `/clubs/${club}/member`);
  await call(0, 'POST', `/clubs/${club}/polls`, { works: films.map((f) => f.id), days: 3 });
  const poll = (await call(1, 'GET', `/clubs/${club}`)).body.poll;
  assert.deepEqual(poll.options.map((o: { n: number | null }) => o.n), [null, null, null]);
  assert.equal((await call(2, 'PUT', `/polls/${poll.id}/vote`, { workId: films[1]!.id })).code, 403);
  await call(1, 'PUT', `/polls/${poll.id}/vote`, { workId: films[1]!.id });
  assert.deepEqual((await call(1, 'PUT', `/polls/${poll.id}/vote`, { workId: films[2]!.id })).body.options.map((o: { n: number }) => o.n), [0, 0, 1]);

  await call(0, 'PUT', `/events/${ev.id}`, { ...show, clubId: club, place: 'Другое место' });
  await call(0, 'DELETE', `/events/${ev.id}`);
  assert.deepEqual(said, ['poll', 'eventMoved', 'eventMoved', 'eventCancelled', 'eventCancelled']);
  assert.equal((await call(1, 'GET', '/events')).body.items.some((e: { id: string }) => e.id === ev.id), false);
  await db.insert(blocks).values({ blockerId: p[0]!.id, blockedId: p[1]!.id });
  assert.equal((await call(1, 'GET', `/clubs/${club}`)).code, 404);
});

test('знакомства: 18+, проверка автором, без имени до взаимности, открытое закрывается', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const asked = new Map<string, Date>();
  const reported: string[] = [];
  const bot = { ask: async (_: string, id: string, at: Date) => void asked.set(id, at), people: async () => {}, telegram: async () => 'real_name', report: async (id: string) => void reported.push(id) } as never;
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production', PEOPLE: 'on', ADMIN_TG_ID: 1 } as Config, db, jobs: createJobs(db), tmdb: {} as never, books: {} as never, ai: {} as never, bot });
  t.after(() => app.close());
  const n = Date.now() + 200;
  const p = await db.insert(users).values([1, 2, 3].map((i) => ({ tgId: n + i, name: `Секрет${i} Фамилия`, photoUrl: `https://t.me/i/${i}.jpg` }))).returning();
  const call = async (who: number, method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, payload?: object) => {
    const r = await app.inject({ method, url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(p[who]!.id, SECRET)}` }, ...(payload ? { payload } : {}) });
    return { code: r.statusCode, body: r.json(), text: r.body };
  };
  const form = { lookingFor: ['talk'], phrase: 'Люблю Тарковского', birthYear: 1995, district: 'Юнусабад', hideDistrict: true };
  assert.equal((await call(0, 'PUT', '/dating/profile', form)).body.error, 'few-ratings');
  const films = await db.insert(works).values(Array.from({ length: 30 }, (_, i) => ({ kind: 'film' as const, originalTitle: `Ф${i}` }))).returning();
  await db.insert(entries).values(p.flatMap((u) => films.map((f, i) => ({ userId: u.id, workId: f.id, rating2: 1 + (i % 10) }))));
  assert.equal((await call(0, 'PUT', '/dating/profile', { ...form, birthYear: new Date().getFullYear() - 18 })).body.error, 'age');
  for (const i of [0, 1, 2]) assert.equal((await call(i, 'PUT', '/dating/profile', form)).code, 200);
  assert.equal((await call(0, 'GET', '/dating')).body.status, 'pending');
  assert.equal((await call(0, 'GET', '/dating/cards')).code, 403);
  for (const i of [0, 1]) await decideEntry(db, 'date', p[i]!.id, stamp(asked.get(p[i]!.id)!), true, 1);

  // непроверенного третьего нет; ни имени, ни фото, ни скрытого района, ни номера человека
  const cards = await call(0, 'GET', '/dating/cards');
  assert.equal(cards.body.items.length, 1);
  for (const secret of ['Секрет', 'Фамилия', 'i/2.jpg', 'Юнусабад', p[1]!.id]) assert.equal(cards.text.includes(secret), false, secret);
  assert.deepEqual([cards.body.items[0].common, cards.body.items[0].loved.length], [30, 6]);
  const two = cards.body.items[0].id;
  const one = (await call(1, 'GET', '/dating/cards')).body.items[0].id;

  // первый интерес остаётся тайной
  assert.equal((await call(0, 'PUT', `/dating/cards/${two}`, { interested: true })).body.mutual, false);
  assert.equal((await call(0, 'PUT', `/dating/matches/${two}/share`, { photo: true })).body.error, 'not-mutual');
  assert.deepEqual((await call(1, 'GET', '/dating/matches')).body.items, []);
  await call(1, 'PUT', `/dating/cards/${one}`, { interested: false });
  await call(1, 'DELETE', `/dating/cards/${one}`);
  assert.equal((await call(1, 'PUT', `/dating/cards/${one}`, { interested: true })).body.mutual, true);
  let m = (await call(0, 'GET', '/dating/matches')).body.items[0];
  assert.deepEqual([m.name, m.photo, m.telegram, m.handle], ['Секрет2', null, null, null]);
  await call(1, 'PUT', `/dating/matches/${one}/share`, { photo: true, telegram: true });
  m = (await call(0, 'GET', '/dating/matches')).body.items[0];
  assert.deepEqual([m.photo, m.telegram, m.gavePhoto], ['https://t.me/i/2.jpg', 'real_name', false]);
  await call(1, 'PUT', `/dating/matches/${one}/share`, { telegram: false });
  assert.equal((await call(0, 'GET', '/dating/matches')).body.items[0].telegram, null);

  // правка текста снова идёт на проверку, и старая кнопка её не пускает
  const old = stamp(asked.get(p[1]!.id)!);
  await call(1, 'PUT', '/dating/profile', { ...form, phrase: 'Другой текст' });
  assert.equal((await decideEntry(db, 'date', p[1]!.id, old, true, 1)).tell, null);
  assert.deepEqual((await call(0, 'GET', '/dating/matches')).body.items, []);
  await decideEntry(db, 'date', p[1]!.id, stamp(asked.get(p[1]!.id)!), true, 1);

  // жалоба: оба исчезают друг для друга, автор убирает анкету
  assert.equal((await call(0, 'POST', `/dating/cards/${two}/report`, { reason: 'rude' })).code, 200);
  assert.deepEqual([(await call(0, 'GET', '/dating/matches')).body.items, (await call(1, 'GET', '/dating/matches')).body.items, (await call(1, 'GET', '/dating/cards')).body.items], [[], [], []]);
  await decideReport(db, reported[0]!, 'remove', 1);
  assert.equal((await call(1, 'GET', '/dating')).body.status, 'rejected');
  await call(0, 'DELETE', '/dating/profile');
  assert.equal((await call(0, 'GET', '/dating')).body.status, 'none');
});

test('афиша и рейтинги книг: сбор, отметки человека, сбой сайта', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  await db.execute(sql`delete from tmdb_kept where key in ('afisha', 'afisha.tried', 'books.hot')`);
  await db.execute(sql`delete from job_queue where name in ('afisha.refresh', 'books.hot')`);
  const id = 800_000_000 + (Date.now() % 1e8);
  const tmdb = { searchMovie: async (q: string) => (q === 'Dune: Part Three' ? [{ id: String(id), title: 'Дюна: Часть третья', originalTitle: q, year: 2026, posterPath: '/d.jpg' }] : []) } as unknown as TmdbClient;
  const jobs = createJobs(db);
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/app/', NODE_ENV: 'production' } as Config, db, jobs, tmdb, books: {} as never, ai: {} as never });
  t.after(() => app.close());
  const [a, b] = await db.insert(users).values([{ tgId: Date.now() + 71, name: 'А' }, { tgId: Date.now() + 72, name: 'Б' }]).returning();
  const [w] = await db.insert(works).values({ kind: 'film', tmdbId: id, originalTitle: 'Dune: Part Three' }).returning();
  await db.insert(userWorks).values({ userId: a!.id, workId: w!.id, status: 'want' });
  await db.insert(entries).values({ userId: b!.id, workId: w!.id });
  const get = async (path: string, who = a!) => (await app.inject({ url: `/v1${path}`, headers: { authorization: `Bearer ${issueSession(who.id, SECRET)}` } })).json();

  assert.equal((await app.inject({ url: '/v1/afisha' })).statusCode, 401);
  const first = await get('/afisha');
  assert.deepEqual([first.films, first.updating], [[], true]);
  assert.equal(await db.$count(jobQueue, eq(jobQueue.name, 'afisha.refresh')), 1);

  const asked: string[] = [];
  const site = async (u: string) => (asked.push(u), u.includes('/movie/12/') ? filmHtml('Местное кино', 'Местное кино') : u.includes('/movie/') ? filmHtml() : cityPage(['11', '12'], [5, 9]));
  await refreshAfisha(db, tmdb, site, Date.now() + 60_000, 0);
  assert.equal(asked.length, 3);
  const mine = await get('/afisha');
  assert.deepEqual(mine.films.map((f: { title: string; tmdbId: number | null; poster: string | null; want: boolean; seen: boolean }) => [f.title, f.tmdbId, f.poster, f.want, f.seen]), [['Дюна: Часть третья', id, '/d.jpg', true, false], ['Местное кино', null, null, false, false]]);
  assert.deepEqual([(await get('/afisha', b!)).films[0].want, (await get('/afisha', b!)).films[0].seen], [false, true]);

  // сайт сменил вёрстку или лёг: прежнее расписание остаётся
  await assert.rejects(refreshAfisha(db, tmdb, async () => '<html>Captcha</html>', Date.now() + 60_000, 0));
  await assert.rejects(refreshAfisha(db, tmdb, async (u) => (u.includes('/movie/') ? '<h1>' : cityPage(['11'], [5])), Date.now() + 60_000, 0));
  assert.equal((await get('/afisha')).films.length, 2);
  // вчерашнее сегодняшним не называем, а после неудачной попытки полчаса не стучимся
  await db.execute(sql`update tmdb_kept set data = jsonb_set(data, '{day}', '"2020-01-01"') where key = 'afisha'`);
  await db.execute(sql`update tmdb_kept set at = now() - interval '10 minutes' where key = 'afisha.tried'`);
  await db.execute(sql`delete from job_queue where name = 'afisha.refresh'`);
  const old = await get('/afisha');
  assert.deepEqual([old.films, old.updating], [[], false]);
  assert.equal(await db.$count(jobQueue, eq(jobQueue.name, 'afisha.refresh')), 0);

  assert.equal((await get('/books/hot')).lists[1].books[1].refs, null);
  const books = { search: async (q: string) => {
    if (q.startsWith('Книжная кухня')) throw new Error('упало');
    return { items: [{ refs: { google: 'x' }, title: '1984', authors: ['Кто-то Другой'], cover: 'https://a/1.jpg' }, { refs: { google: 'y' }, title: '1984', authors: ['Джордж Оруэлл'], cover: 'https://a/2.jpg' }, { refs: { google: 'z' }, title: 'Odam boʻlish qiyin', authors: ['Oʻlmas Umarbekov'], cover: null }], failed: [] };
  } } as unknown as Parameters<typeof findHot>[1];
  await findHot(db, books, Date.now() + 60_000, 0);
  const hot = await get('/books/hot');
  assert.deepEqual([hot.lists[1].books[1].refs, hot.lists[1].books[1].poster], [{ google: 'y' }, 'https://a/2.jpg']);
  assert.deepEqual(hot.lists[0].books.map((x: { refs: unknown }) => x.refs), [{ google: 'z' }, null, null, null]);
});
