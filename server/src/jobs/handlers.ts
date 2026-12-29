import { cleanMessage, dropOldFaults } from '../services/faults.ts';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import type { JobName, Jobs } from './queue.ts';
import type { TmdbClient } from '../services/tmdb.ts';
import { refreshOne, saveDetails, undetailedOf } from '../services/details.ts';
import { plainName, type MainBot } from '../bot/bots.ts';
import { entries, eventRsvps, events, importRows, imports, reviews, users, userWorks, works } from '../db/schema.ts';
import { BOT_TEXTS as T } from '../bot/texts.ts';
import { bestMatch } from '../import/matching.ts';
import type { ImportedFilm } from '../import/letterboxd.ts';
import { placeFavorite } from '../services/favorites.ts';
import { langOf, translateOne, untranslatedOf } from '../services/titles.ts';
import { paintOne, unpainted } from '../services/spines.ts';
import { refreshSeries, staleSeries } from '../services/series.ts';
import { remind } from '../services/reminders.ts';
import { dropOldTrash } from '../services/trash.ts';
import { dropOldStories } from '../api/story.ts';
import { createSite, refreshAfisha, type Site } from '../services/cinema.ts';
import { findHot } from '../services/hotBooks.ts';
import type { BooksClient } from '../services/books.ts';
import { moveLists } from '../services/moveLists.ts';
import { recomputeScale, toRating2 } from '../services/scaleStore.ts';

interface Ctx {
  db: Db;
  jobs: Jobs;
  tmdb: TmdbClient;
  bot: MainBot;
  books?: BooksClient;
  site?: Site; // откуда берём афишу кинотеатров
  passGapSec?: number;
}

const str = (v: unknown) => String(v);

const IMPORT_PARALLEL = 8; // запросов к TMDB одновременно
const IMPORT_PASSES = 4; // сколько раз возвращаться к строкам, на которых TMDB не ответил

async function inParallel<T>(items: readonly T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

// Фильмы уже перенесены: из-за недошедшего сообщения переносить заново не нужно.
const quiet = (e: unknown) => console.warn('Сообщение о переносе не ушло:', cleanMessage(e));

export function registerHandlers({ db, jobs, tmdb, bot, books, site = createSite(), passGapSec = 30 }: Ctx) {

  // ── Импорт: сопоставление с TMDB и запись в дневник ──
  async function applyFilmRow(userId: string, workId: string, film: ImportedFilm) {
    // «Нравится» в Letterboxd стоит на фильме, у нас — на записи: отдаём последнему просмотру
    const last = [...film.entries].sort((a, b) => (a.watchedOn ?? '').localeCompare(b.watchedOn ?? '')).at(-1);
    for (const e of film.entries) {
      await db
        .insert(entries)
        .values({
          userId,
          workId,
          watchedOn: e.watchedOn,
          rating2: e.rating == null ? null : toRating2(e.rating),
          rewatch: e.rewatch,
          liked: !!film.liked && e === last,
          tags: e.tags,
          source: 'import',
          clientId: `lb:${workId}:${e.watchedOn ?? 'nodate'}:${e.rewatch ? 'r' : 'f'}`, // повторный импорт не дублирует
        })
        .onConflictDoNothing()
        .returning({ id: entries.id })
        .then(async ([row]) => {
          if (row && e.review) await db.insert(reviews).values({ entryId: row.id, body: e.review }).onConflictDoNothing();
        });
    }
    if (film.want) {
      await db.insert(userWorks).values({ userId, workId, status: 'want' }).onConflictDoNothing();
    }
    if (film.favorite != null) await placeFavorite(db, userId, workId, film.favorite);
  }

  async function ensureFilm(tmdbId: number, fallbackTitle: string, year: number | null, posterPath: string | null): Promise<string> {
    const found = await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) });
    if (found) return found.id;
    const [w] = await db
      .insert(works)
      .values({ kind: 'film', tmdbId, originalTitle: fallbackTitle, year, posterPath })
      .onConflictDoNothing()
      .returning({ id: works.id });
    if (w) {
      await jobs.send('catalog.refresh', { workId: w.id }); // подробности (русское название, жанры, режиссёр) — отдельной задачей
      return w.id;
    }
    return (await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) }))!.id;
  }

  // Большая история не помещается в один запуск: к сроку until ставим продолжение, оно берёт оставшиеся строки.
  jobs.work('import.run', async ({ importId, pass: p }, { until }) => {
    const pass = Number(p ?? 0);
    const imp = await db.query.imports.findFirst({ where: eq(imports.id, str(importId)) });
    if (!imp) return;
    await db.update(imports).set({ status: 'running' }).where(eq(imports.id, imp.id));
    // Счёт всегда из базы: после перезапуска или повтора он не съедет.
    const matchedNow = () => db.$count(importRows, and(eq(importRows.importId, imp.id), eq(importRows.status, 'matched')));
    const pending = () => db.query.importRows.findMany({ where: and(eq(importRows.importId, imp.id), eq(importRows.status, 'pending')) });

    let done = 0;
    const importRow = async (row: typeof importRows.$inferSelect) => {
      const candidates = await tmdb.searchMovie(row.title, row.year, 'en-US');
      const best = bestMatch(row.title, row.year, candidates);
      if (!best) {
        await db.update(importRows).set({ status: 'not-found' }).where(eq(importRows.id, row.id));
        return;
      }
      const c = best.candidate;
      const workId = await ensureFilm(Number(c.id), c.originalTitle ?? c.title, c.year, c.posterPath ?? null);
      await applyFilmRow(imp.userId, workId, row.payload as ImportedFilm);
      await db.update(importRows).set({ status: 'matched', workId, confidence: best.confidence }).where(eq(importRows.id, row.id));
      if (++done % 50 === 0) await db.update(imports).set({ matched: await matchedNow() }).where(eq(imports.id, imp.id));
    };

    // Книги: сопоставление через Google Books — следующий шаг, строки остаются в ожидании.
    let left = imp.source === 'letterboxd' ? await pending() : [];
    if (left.length) {
      let cut = false;
      // Одна строка с ошибкой не останавливает остальные: она остаётся pending до следующего круга.
      await inParallel(left, IMPORT_PARALLEL, async (row) => {
        if (Date.now() > until) cut = true;
        else await importRow(row).catch((e) => console.error('[import]', imp.id, row.id, cleanMessage(e)));
      });
      left = await pending();
      if (left.length && (cut || pass + 1 < IMPORT_PASSES)) {
        await db.update(imports).set({ matched: await matchedNow() }).where(eq(imports.id, imp.id));
        await jobs.send('import.run', { importId, pass: cut ? pass : pass + 1 }, { startAfter: cut ? 0 : (pass + 1) * passGapSec });
        return;
      }
    }

    const matched = await matchedNow();
    const status = left.length ? 'failed' : 'done';
    // Списки собираем, когда нашли все фильмы: иначе порядок был бы с дырами
    const moved = left.length ? 0 : await moveLists(db, imp);
    await db.update(imports).set({ status, matched }).where(eq(imports.id, imp.id));
    await recomputeScale(db, imp.userId, 'film');
    const u = await db.query.users.findFirst({ where: eq(users.id, imp.userId) });
    if (!u?.tgId) return;
    const lang = langOf(u.lang);
    const notFound = imp.total - matched - left.length;
    const text = left.length
      ? T.importStuck[lang](matched, imp.total)
      : notFound > 0
        ? T.importPart[lang](matched, imp.total, notFound)
        : T.importDone[lang](matched);
    await bot.notify(u.tgId, moved ? `${text}. ${T.importLists[lang](moved)}` : text, left.length ? 'import' : 'diary', lang).catch(quiet);
  });

  jobs.work('import.apply-row', async ({ rowId }) => {
    const row = await db.query.importRows.findFirst({ where: eq(importRows.id, str(rowId)) });
    if (!row?.workId) return;
    const imp = await db.query.imports.findFirst({ where: eq(imports.id, row.importId) });
    if (!imp) return;
    await applyFilmRow(imp.userId, row.workId, row.payload as ImportedFilm);
    await recomputeScale(db, imp.userId, 'film');
  });

  // ── Каталог: подробности из TMDB ──
  jobs.work('catalog.refresh', async ({ workId }) => {
    const w = await db.query.works.findFirst({ where: eq(works.id, str(workId)) });
    if (!w?.tmdbId || w.kind !== 'film') return;
    await saveDetails(db, w.id, await tmdb.movie(w.tmdbId));
  });

  // Обойти фильмы пачками. Время вышло: ставим продолжение. Часть не ответила: ошибка, и очередь
  // повторит задачу позже, загруженное заново не спрашиваем.
  async function crawl<T>(name: JobName, data: Record<string, unknown>, items: T[], until: number, load: (x: T) => Promise<unknown>) {
    let done = 0;
    let failed: { n: number; last: string } = { n: 0, last: '' };
    await inParallel(items, IMPORT_PARALLEL, async (x) => {
      if (Date.now() > until) return;
      await load(x).then(
        () => void done++,
        (e) => void (failed = { n: failed.n + 1, last: cleanMessage(e) }),
      );
    });
    const left = items.length - done;
    if (items.length) console.log(`[${name}] загружено ${done}, осталось ${left}`);
    if (left > failed.n) await jobs.send(name, data);
    else if (failed.n) throw new Error(`Не загрузилось фильмов: ${failed.n}. ${failed.last}`);
  }

  // Человек выбрал английский или узбекский: названия для фильмов, добавленных раньше
  jobs.work('catalog.translate', async ({ userId }, { until }) =>
    crawl('catalog.translate', { userId }, await untranslatedOf(db, str(userId)), until, (id) => translateOne(db, tmdb, id)));

  // Итоги года открыли, а у части фильмов нет тем и актёров: они добавлены до того, как мы стали их хранить
  jobs.work('catalog.year', async ({ userId, year }, { until }) =>
    crawl('catalog.year', { userId, year }, await undetailedOf(db, str(userId), Number(year)), until, ({ id, tmdbId }) => refreshOne(db, tmdb, id, tmdbId)));

  // Цвета корешков для вкладки «Книги»
  jobs.work('catalog.spines', async ({ userId }, { until }) =>
    crawl('catalog.spines', { userId }, await unpainted(db, str(userId)), until, (poster) => paintOne(db, poster)));

  // ── Показы: напоминания за сутки и за 2 часа, вечером — «Был на показе?» ──
  jobs.work('events.schedule-reminders', async ({ eventId, userId }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    if (!ev) return;
    const t = ev.startsAt.getTime();
    for (const before of [24 * 3600_000, 2 * 3600_000]) {
      if (t - before > Date.now()) {
        await jobs.send('events.remind', { eventId, userId, at: t }, { startAfter: new Date(t - before), singletonKey: `${eventId}:${userId}:${t}:${before}` });
      }
    }
    await jobs.send('events.after', { eventId, userId, at: t }, { startAfter: new Date(t + 3 * 3600_000), singletonKey: `${eventId}:${userId}:${t}:after` });
  });

  // Напоминание могло задержаться, а планы поменяться: проверяем перед отправкой
  const goingTo = async (eventId: unknown, userId: unknown) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    const u = await db.query.users.findFirst({ where: and(eq(users.id, str(userId)), isNull(users.deletedAt)) });
    const going = await db.$count(eventRsvps, and(eq(eventRsvps.eventId, str(eventId)), eq(eventRsvps.userId, str(userId)), eq(eventRsvps.status, 'going')));
    return ev && u && going && ev.status === 'published' && u.notificationGroups?.events !== false ? { ev, u, lang: langOf(u.lang) } : null;
  };
  jobs.work('events.remind', async ({ eventId, userId, at }) => {
    const x = await goingTo(eventId, userId);
    if (!x || x.ev.startsAt.getTime() < Date.now() || (at && Number(at) !== x.ev.startsAt.getTime())) return; // перенесли: на новое время своё напоминание
    const time = x.ev.startsAt.toLocaleString(x.lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
    await bot.notify(x.u.tgId, T.eventSoon[x.lang](`${plainName(x.ev.title)}, ${plainName(x.ev.place)}`, time), `event_${x.ev.id}`, x.lang);
  });

  jobs.work('events.after', async ({ eventId, userId, at }) => {
    const x = await goingTo(eventId, userId);
    if (x && (!at || Number(at) === x.ev.startsAt.getTime())) await bot.notify(x.u.tgId, T.eventAfter[x.lang](plainName(x.ev.title)), `event_${x.ev.id}`, x.lang);
  });

  // ── Сериалы: 60 дней без отметок — тихо на паузу ──
  jobs.work('series.autopause', async () => {
    await db
      .update(userWorks)
      .set({ status: 'paused' })
      .where(
        and(
          eq(userWorks.status, 'in_progress'),
          lt(userWorks.updatedAt, new Date(Date.now() - 60 * 86_400_000)),
          sql`${userWorks.workId} in (select id from works where kind = 'series')`,
        ),
      );
  });

  // Новые серии у тех сериалов, которые сейчас смотрят или ждут
  jobs.work('series.refresh', async (_, { until }) => crawl('series.refresh', {}, await staleSeries(db), until, (w) => refreshSeries(db, tmdb, w.id, w.tmdbId)));

  // ── Аккаунт ──
  jobs.work('account.purge', async ({ userId }) => {
    const u = await db.query.users.findFirst({ where: eq(users.id, str(userId)) });
    if (u?.deletedAt && Date.now() - u.deletedAt.getTime() >= 29 * 86_400_000) {
      await db.delete(users).where(eq(users.id, u.id)); // всё остальное удаляется каскадом
    }
  });

  jobs.work('account.export', async ({ userId }) => {
    const u = await db.query.users.findFirst({ where: and(eq(users.id, str(userId)), isNull(users.deletedAt)) });
    if (!u) return;
    const rows = await db.execute<{ kind: string; title: string; author: string | null; year: number | null; watched_on: string | null; rating2: number | null; rewatch: boolean; liked: boolean; in_cinema: boolean; tags: string[] | null; review: string | null }>(sql`
      select w.kind, w.original_title as title, array_to_string(w.directors, ', ') as author, w.year, e.watched_on, e.rating2, e.rewatch, e.liked, e.in_cinema, e.tags, r.body as review
      from entries e join works w on w.id = e.work_id left join reviews r on r.entry_id = e.id
      where e.user_id = ${u.id} order by e.watched_on nulls first`);
    const q = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const csv = ['Name,Year,Watched Date,Rating,Rewatch,Tags,Review,Liked,In Cinema']
      .concat(rows.rows.filter((r) => r.kind === 'film').map((r) => [q(r.title), r.year ?? '', r.watched_on ?? '', r.rating2 == null ? '' : r.rating2 / 2, r.rewatch ? 'Yes' : '', q(r.tags?.join(', ')), q(r.review), r.liked ? 'Yes' : '', r.in_cinema ? 'Yes' : ''].join(',')))
      .join('\n');
    const { InputFile } = await import('grammy');
    await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(csv, 'utf8'), 'kinokubrik-diary.csv'), {
      caption: T.exportFilms[langOf(u.lang)],
    });
    const want = await db.execute<{ title: string; year: number | null }>(sql`
      select w.original_title as title, w.year from user_works u join works w on w.id = u.work_id
      where u.user_id = ${u.id} and u.status = 'want' and w.kind = 'film' order by u.updated_at desc`);
    if (want.rows.length) {
      const list = ['Name,Year'].concat(want.rows.map((r) => `${q(r.title)},${r.year ?? ''}`)).join('\n');
      await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(list, 'utf8'), 'kinokubrik-watchlist.csv'), { caption: T.exportWant[langOf(u.lang)] });
    }
    const series = await db.execute<{ title: string; season: number; number: number; on: string | null; rating2: number | null }>(sql`
      select w.original_title as title, e.season, e.number, m.watched_on::text as "on", m.rating2 from episode_marks m join episodes e on e.id = m.episode_id join works w on w.id = e.work_id
      where m.user_id = ${u.id} order by w.original_title, w.id, e.season, e.number`);
    const whole = rows.rows.filter((r) => r.kind === 'series');
    if (series.rows.length || whole.length) {
      const file = ['Series,Season,Episode,Watched Date,Rating,Review']
        .concat(whole.map((r) => [q(r.title), '', '', r.watched_on ?? '', r.rating2 == null ? '' : r.rating2 / 2, q(r.review)].join(',')))
        .concat(series.rows.map((r) => [q(r.title), r.season, r.number, r.on ?? '', r.rating2 == null ? '' : r.rating2 / 2, ''].join(','))).join('\n');
      await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(file, 'utf8'), 'kinokubrik-series.csv'), { caption: T.exportSeries[langOf(u.lang)] });
    }
    const own = await db.execute<{ list: string; place: number; title: string; year: number | null; note: string | null }>(sql`
      select l.title as list, i.position + 1 as place, w.original_title as title, w.year, i.note from lists l join list_items i on i.list_id = l.id join works w on w.id = i.work_id
      where l.owner_id = ${u.id} and l.kind = 'own' and l.deleted_at is null order by l.created_at, l.id, i.position`);
    if (own.rows.length) {
      const file = ['List,Position,Name,Year,Note'].concat(own.rows.map((r) => `${q(r.list)},${r.place},${q(r.title)},${r.year ?? ''},${q(r.note)}`)).join('\n');
      await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(file, 'utf8'), 'kinokubrik-lists.csv'), { caption: T.exportLists[langOf(u.lang)] });
    }
    const shelf = await db.execute<{ id: string; title: string; author: string | null; year: number | null; status: string; page: number | null; pages: number | null; felt: string | null }>(sql`
      select w.id, w.original_title as title, array_to_string(w.directors, ', ') as author, w.year, u.status, u.progress as page, coalesce(u.pages, w.pages) as pages, array_to_string(u.felt, ' ') as felt
      from user_works u join works w on w.id = u.work_id where u.user_id = ${u.id} and w.kind = 'book' order by u.updated_at desc`);
    const notes = await db.execute<{ title: string; author: string | null; quote: boolean; page: number | null; body: string; on: string }>(sql`
      select w.original_title as title, array_to_string(w.directors, ', ') as author, n.quote, n.page, n.body, to_char(n.created_at at time zone 'Asia/Tashkent', 'YYYY-MM-DD') as "on"
      from book_notes n join works w on w.id = n.work_id where n.user_id = ${u.id} order by w.original_title, w.id, n.page nulls last, n.created_at`);
    if (notes.rows.length) {
      const file = ['Title,Author,Type,Page,Text,Date'].concat(notes.rows.map((n) => [q(n.title), q(n.author), n.quote ? 'цитата' : 'заметка', n.page ?? '', q(n.body), n.on].join(','))).join('\n');
      await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(file, 'utf8'), 'kinokubrik-quotes.csv'), { caption: T.exportNotes[langOf(u.lang)] });
    }
    if (!shelf.rows.length) return;
    const SHELF: Record<string, string> = { want: 'хочу прочитать', in_progress: 'читаю', paused: 'отложил', dropped: 'бросил', done: 'прочитал' };
    const read = rows.rows.filter((r) => r.kind === 'book');
    const books = ['Title,Author,Year,Shelf,Page,Pages,Date Read,My Rating,Review,Moods']
      .concat(shelf.rows.flatMap((b) => {
        const mine = read.filter((r) => r.title === b.title && r.author === b.author);
        return (mine.length ? mine : [null]).map((r) =>
          [q(b.title), q(b.author), b.year ?? '', q(SHELF[b.status] ?? b.status), b.page ?? '', b.pages ?? '', r?.watched_on ?? '', r?.rating2 == null ? '' : r.rating2 / 2, q(r?.review), b.felt ?? ''].join(','));
      }))
      .join('\n');
    await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(books, 'utf8'), 'kinokubrik-books.csv'), { caption: T.exportBooks[langOf(u.lang)] });
  });

  jobs.work('faults.clean', async () => {
    await dropOldFaults(db);
    await dropOldStories(db);
    await dropOldTrash(db);
  });
  jobs.work('reminders.daily', async () => void (await remind(db, bot)));

  // ── Что идёт в кино и что читают ──
  jobs.work('afisha.refresh', async (_, { until }) => refreshAfisha(db, tmdb, site, until));
  jobs.work('books.hot', async (_, { until }) => void (books && (await findHot(db, books, until))));

  // Раз в сутки, в 4 утра по Ташкенту.
  jobs.daily('faults.clean', 23);
  jobs.daily('series.autopause', 23);
  jobs.daily('series.refresh', 23);
  jobs.daily('afisha.refresh', 23);
  jobs.daily('reminders.daily', 13); // шесть вечера: есть время почитать. Будит крон из deploy.ts
}
