import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { buildApp } from '../src/app.ts';
import { issueSession } from '../src/auth/session.ts';
import type { Config } from '../src/config.ts';
import { createDb } from '../src/db/client.ts';
import { entries, importRows, imports, users, works, workTexts } from '../src/db/schema.ts';
import { registerHandlers } from '../src/jobs/handlers.ts';
import type { Jobs } from '../src/jobs/queue.ts';
import type { TmdbClient } from '../src/services/tmdb.ts';

// Настоящие запросы к PostgreSQL. Нужна пустая база:
//   TEST_DATABASE_URL=postgres://… npm test
const url = process.env.TEST_DATABASE_URL;
const SECRET = 's'.repeat(40);

test('база: карточка, «наравне», правка оценки, импорт со сбоями', { skip: !url && 'нет TEST_DATABASE_URL' }, async (t) => {
  const { db, pool } = createDb(url!);
  t.after(() => pool.end());
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });

  const handlers = new Map<string, (d: Record<string, unknown>) => Promise<void>>();
  const jobs: Jobs = { send: async () => {}, work: async (n, h) => void handlers.set(n, h), schedule: async () => {}, stop: async () => {} };
  const broken = new Set(['Сбой']);
  const tmdb = {
    async searchMovie(title: string, year?: number | null) {
      if (broken.has(title)) throw new Error('TMDB 502');
      return title === 'Нет такого' ? [] : [{ id: String(title.length * 1000 + (year ?? 0)), title, originalTitle: title, year: year ?? null, posterPath: '/p.jpg' }];
    },
    trending: async () => [{ id: '1', title: 'Новинка', originalTitle: 'New', year: 2026, posterPath: '/n.jpg' }],
  } as unknown as TmdbClient;
  const said: string[] = [];
  await registerHandlers({
    db, jobs, tmdb, admin: {} as never, bot: { notify: async (_: number, s: string) => void said.push(s) } as never,
    pause: async () => void broken.clear(), // к следующему кругу TMDB «ожил»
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
  await handlers.get('import.run')!({ importId: imp!.id });
  const st = await get(`/imports/${imp!.id}`);
  assert.deepEqual([st.status, st.matched, st.notFound.length], ['done', 2, 1]);
  assert.match(said[0]!, /Перенесли 2 из 3/);

  const mine = await db.select({ d: entries.watchedOn, liked: entries.liked }).from(entries)
    .innerJoin(works, eq(works.id, entries.workId)).where(eq(works.originalTitle, 'Обычный')).orderBy(entries.watchedOn);
  assert.deepEqual(mine.map((e) => e.liked), [false, true]);
  const [w] = await db.select().from(works).where(eq(works.originalTitle, 'Обычный'));
  assert.deepEqual((await get('/me/profile')).favorites.map((f: { title: string }) => f.title), ['Солярис', 'Сталкер', 'Обычный']);
  assert.equal(w!.posterPath, '/p.jpg'); // постер сразу, не дожидаясь фоновой задачи
});
