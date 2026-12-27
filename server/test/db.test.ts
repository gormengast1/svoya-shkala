import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { buildApp } from '../src/app.ts';
import { signInitData } from '../src/auth/initData.ts';
import { issueSession } from '../src/auth/session.ts';
import type { Config } from '../src/config.ts';
import { createDb } from '../src/db/client.ts';
import { entries, importRows, imports, jobQueue, users, works, workTexts } from '../src/db/schema.ts';
import { registerHandlers } from '../src/jobs/handlers.ts';
import { createFaults, faultsText } from '../src/services/faults.ts';
import { getStats } from '../src/services/stats.ts';
import { createJobs } from '../src/jobs/queue.ts';
import type { TmdbClient } from '../src/services/tmdb.ts';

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
    db, jobs, tmdb, admin: {} as never, bot: { notify: async (_: number, s: string) => void said.push(s) } as never,
    passGapSec: 0,
  });
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/app/', NODE_ENV: 'production' } as Config, db, jobs, tmdb, ai: {} as never });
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
  assert.deepEqual(profile.counts, { films: 3, diary: 5, liked: 0, reviews: 0, want: 0 });
  type Row = { title: string; rating: number };
  const grid = async (query: string) => (await get(`/me/films?${query}`)).items.map((f: Row) => [f.title, f.rating]);
  assert.deepEqual(await grid('sort=rating'), [['Сталкер', 5], ['Солярис', 4.5], ['Alien', 3]]);
  assert.deepEqual(await grid('rating=4.5'), [['Солярис', 4.5]]); // последняя оценка, а не любая из прошлых
  const page = await get('/me/films?limit=2');
  assert.deepEqual([page.items.length, page.total, page.next], [2, 3, 2]);
  await send('POST', '/entries', { workId: alien!.id, watchedOn: null, rating: null, liked: true, review: { body: 'Страшно', spoiler: true } });
  profile = await get('/me/profile');
  assert.deepEqual(profile.counts, { films: 3, diary: 5, liked: 1, reviews: 1, want: 0 });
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
});

test('вход: без списка никого, дальше по списку', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const BOT = '1:test';
  const enter = async (id: number, ACCESS = '', token = BOT) => {
    const app = await buildApp({ config: { ACCESS, BOT_TOKEN: BOT, SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, ai: {} as never });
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
});

test('вход открыт всем: чужие записи не видны и не меняются, статистика считает людей', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  const BOT = '1:test';
  const app = await buildApp({ config: { ACCESS: 'all', BOT_TOKEN: BOT, SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, ai: {} as never });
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

  const [film] = await db.insert(works).values({ kind: 'film', originalTitle: 'Чужое', year: 2001 }).returning();
  const made = (await a.call('POST', '/entries', { workId: film!.id, rating: 5, liked: true, watchedOn: '2026-05-01', review: { body: 'Личное' } })).json();
  await a.call('PUT', `/me/want/${film!.id}`);
  await a.call('PUT', '/me/favorites', { ids: [film!.id] });
  const [imp] = await db.insert(imports).values({ userId: a.id, source: 'letterboxd', status: 'done' }).returning();

  // всё, что отдаёт второму человеку сервер, не должно упоминать чужой фильм
  for (const path of ['/me/diary', '/me/diary?year=2026', '/me/films', '/me/films?min=4', '/me/reviews', '/me/want', '/me/profile', '/me/recap?year=2026', '/me/scale']) {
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
  assert.equal((await a.call('GET', '/me/diary')).json().items[0].rating, 5);

  // без входа ничего, неоткрытых разделов нет
  for (const path of ['/me', '/me/diary', '/me/profile', '/search?q=x', `/works/${film!.id}`]) assert.equal((await app.inject({ url: `/v1${path}` })).statusCode, 401, path);
  assert.equal((await b.call('GET', '/events')).statusCode, 404);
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
  const app = await buildApp({ config: { SESSION_SECRET: SECRET, MINI_APP_URL: 'https://x.uz/', NODE_ENV: 'production' } as Config, db, jobs: createJobs(db), tmdb: {} as never, ai: {} as never, fault });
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
