import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import type { Jobs } from './queue.ts';
import type { TmdbClient } from '../services/tmdb.ts';
import type { MainBot, AdminBot } from '../bot/bots.ts';
import { datingProfiles, entries, events, importRows, imports, reports, reviews, users, userWorks, works, workTexts } from '../db/schema.ts';
import { bestMatch } from '../import/matching.ts';
import type { ImportedFilm } from '../import/letterboxd.ts';
import { recomputeScale, toRating2 } from '../services/scaleStore.ts';
import { spareTicketAudience } from '../domain/eventLifecycle.ts';
import type { Ai } from '../services/ai.ts';
import { MAX_FAILURES, pollSource } from '../services/eventSources.ts';
import { eventSources } from '../db/schema.ts';

interface Ctx {
  db: Db;
  jobs: Jobs;
  tmdb: TmdbClient;
  bot: MainBot;
  admin: AdminBot;
  ai?: Ai;
}

const str = (v: unknown) => String(v);

export async function registerHandlers({ db, jobs, tmdb, bot, admin, ai }: Ctx) {
  const tgIdOf = async (userId: string) => (await db.query.users.findFirst({ where: eq(users.id, userId) }))?.tgId;

  // ── Импорт: сопоставление с TMDB и запись в дневник ──
  async function applyFilmRow(userId: string, workId: string, film: ImportedFilm) {
    for (const e of film.entries) {
      await db
        .insert(entries)
        .values({
          userId,
          workId,
          watchedOn: e.watchedOn,
          rating2: e.rating == null ? null : toRating2(e.rating),
          rewatch: e.rewatch,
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
  }

  async function ensureFilm(tmdbId: number, fallbackTitle: string, year: number | null): Promise<string> {
    const found = await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) });
    if (found) return found.id;
    const [w] = await db
      .insert(works)
      .values({ kind: 'film', tmdbId, originalTitle: fallbackTitle, year })
      .onConflictDoNothing()
      .returning({ id: works.id });
    if (w) {
      await jobs.send('catalog.refresh', { workId: w.id }); // подробности (постер, жанры) — отдельной задачей
      return w.id;
    }
    return (await db.query.works.findFirst({ where: and(eq(works.kind, 'film'), eq(works.tmdbId, tmdbId)) }))!.id;
  }

  await jobs.work('import.run', async ({ importId }) => {
    const imp = await db.query.imports.findFirst({ where: eq(imports.id, str(importId)) });
    if (!imp) return;
    await db.update(imports).set({ status: 'running' }).where(eq(imports.id, imp.id));
    const rows = await db.query.importRows.findMany({ where: and(eq(importRows.importId, imp.id), eq(importRows.status, 'pending')) });
    let matched = imp.matched;
    for (const row of rows) {
      if (imp.source !== 'letterboxd') break; // книги: сопоставление через Google Books — следующий шаг
      const candidates = await tmdb.searchMovie(row.title, row.year, 'en-US');
      const best = bestMatch(row.title, row.year, candidates);
      if (!best) {
        await db.update(importRows).set({ status: 'not-found' }).where(eq(importRows.id, row.id));
        continue;
      }
      const workId = await ensureFilm(Number(best.candidate.id), best.candidate.originalTitle ?? best.candidate.title, best.candidate.year);
      await applyFilmRow(imp.userId, workId, row.payload as ImportedFilm);
      await db.update(importRows).set({ status: 'matched', workId, confidence: best.confidence }).where(eq(importRows.id, row.id));
      matched++;
      if (matched % 50 === 0) await db.update(imports).set({ matched }).where(eq(imports.id, imp.id));
    }
    await db.update(imports).set({ status: 'done', matched }).where(eq(imports.id, imp.id));
    await recomputeScale(db, imp.userId, 'film');
    const tg = await tgIdOf(imp.userId);
    const notFound = imp.total - matched;
    if (tg) {
      await bot.notify(
        tg,
        notFound > 0
          ? `Перенесли ${matched} из ${imp.total}. Ещё ${notFound} не нашли сами — можно выбрать вручную`
          : `Перенесли все ${matched}. Твоя шкала готова`,
        notFound > 0 ? `import-${imp.id}` : 'scale',
      );
    }
  });

  await jobs.work('import.apply-row', async ({ rowId }) => {
    const row = await db.query.importRows.findFirst({ where: eq(importRows.id, str(rowId)) });
    if (!row?.workId) return;
    const imp = await db.query.imports.findFirst({ where: eq(imports.id, row.importId) });
    if (!imp) return;
    await applyFilmRow(imp.userId, row.workId, row.payload as ImportedFilm);
    await recomputeScale(db, imp.userId, 'film');
  });

  // ── Каталог: подробности из TMDB ──
  await jobs.work('catalog.refresh', async ({ workId }) => {
    const w = await db.query.works.findFirst({ where: eq(works.id, str(workId)) });
    if (!w?.tmdbId || w.kind !== 'film') return;
    const m = (await tmdb.movie(w.tmdbId)) as {
      title: string; overview?: string; release_date?: string; runtime?: number; poster_path?: string; popularity?: number;
      genres?: { name: string }[]; production_countries?: { iso_3166_1: string }[];
    };
    await db
      .update(works)
      .set({
        releaseDate: m.release_date || null,
        runtimeMin: m.runtime ?? null,
        posterPath: m.poster_path ?? null,
        popularity: m.popularity ?? null,
        genres: m.genres?.map((g) => g.name),
        countries: m.production_countries?.map((c) => c.iso_3166_1),
        refreshedAt: new Date(),
      })
      .where(eq(works.id, w.id));
    await db
      .insert(workTexts)
      .values({ workId: w.id, lang: 'ru', title: m.title, overview: m.overview ?? null, source: 'tmdb' })
      .onConflictDoUpdate({ target: [workTexts.workId, workTexts.lang], set: { title: m.title, overview: m.overview ?? null } });
  });

  // ── Показы: напоминания за сутки и за 2 часа, вечером — «Был на показе?» ──
  await jobs.work('events.schedule-reminders', async ({ eventId, userId }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    if (!ev) return;
    const t = ev.startsAt.getTime();
    for (const before of [24 * 3600_000, 2 * 3600_000]) {
      if (t - before > Date.now()) {
        await jobs.send('events.remind', { eventId, userId }, { startAfter: new Date(t - before), singletonKey: `${eventId}:${userId}:${before}` });
      }
    }
    await jobs.send('events.after', { eventId, userId }, { startAfter: new Date(t + 3 * 3600_000), singletonKey: `${eventId}:${userId}:after` });
  });

  await jobs.work('events.remind', async ({ eventId, userId }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    const tg = await tgIdOf(str(userId));
    if (ev && tg && ev.status === 'published') {
      const time = ev.startsAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
      await bot.notify(tg, `${ev.title} · ${ev.place} · ${time}`, `event-${ev.id}`);
    }
  });

  await jobs.work('events.after', async ({ eventId, userId }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    const tg = await tgIdOf(str(userId));
    if (ev && tg) await bot.notify(tg, `Был на «${ev.title}»? Оцени — запись встанет в дневник с пометкой «в зале»`, `event-${ev.id}-after`);
  });

  // ── События: проверка, перенос/отмена, лишний билет, «хочу на большом экране» ──
  const when = (d: Date) => d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });

  await jobs.work('events.review', async ({ eventIds, by }) => {
    const ids = (eventIds as string[]) ?? [];
    const first = ids[0] ? await db.query.events.findFirst({ where: eq(events.id, ids[0]) }) : null;
    const u = await db.query.users.findFirst({ where: eq(users.id, str(by)) });
    if (first) await admin.askEvents(ids, `${u?.name ?? '?'}: ${ids.length} × ${first.place}\nпервый: «${first.title}», ${when(first.startsAt)}`);
  });

  await jobs.work('events.moved', async ({ eventId, kind }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    if (!ev) return;
    const going = await db.execute<{ tg_id: number }>(sql`select u.tg_id from event_rsvps r join users u on u.id = r.user_id where r.event_id = ${ev.id} and r.status = 'going'`);
    const text = kind === 'cancelled'
      ? `Отменили: «${ev.title}», ${ev.place}. Жаль — посмотри другие показы в «Людях»`
      : `Перенесли: «${ev.title}» теперь ${when(ev.startsAt)}, ${ev.place}. Твоё «Иду» сохранилось`;
    for (const r of going.rows) await bot.notify(r.tg_id, text, kind === 'cancelled' ? 'people' : `event-${ev.id}`);
  });

  await jobs.work('events.spare-ticket', async ({ eventId, from, count }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    if (!ev?.workId) return;
    const rows = await db.execute<{ user_id: string; tg_id: number; score: number | null; going: boolean; blocked: boolean }>(sql`
      select u.id as user_id, u.tg_id, m.score,
        exists (select 1 from event_rsvps r where r.event_id = ${ev.id} and r.user_id = u.id and r.status = 'going') as going,
        exists (select 1 from blocks b where (b.blocker_id = ${str(from)} and b.blocked_id = u.id) or (b.blocker_id = u.id and b.blocked_id = ${str(from)})) as blocked
      from user_works uw join users u on u.id = uw.user_id
      left join match_scores m on (m.a = ${str(from)} and m.b = u.id) or (m.b = ${str(from)} and m.a = u.id)
      where uw.work_id = ${ev.workId} and uw.status = 'want' and u.id <> ${str(from)} and u.deleted_at is null`);
    const audience = spareTicketAudience(rows.rows.map((r) => ({ ...r, wants: true })));
    for (const p of audience) await bot.notify(p.tg_id, `Есть лишний билет (${Number(count)}) на «${ev.title}» — он у тебя в «Хочу». ${when(ev.startsAt)}, ${ev.place}`, `event-${ev.id}`);
  });

  await jobs.work('events.big-screen', async ({ eventId }) => {
    const ev = await db.query.events.findFirst({ where: eq(events.id, str(eventId)) });
    if (!ev?.workId || ev.status !== 'published') return;
    const rows = await db.execute<{ tg_id: number }>(sql`
      select distinct u.tg_id from users u
      where u.deleted_at is null and (
        exists (select 1 from big_screen_wants b where b.user_id = u.id and b.work_id = ${ev.workId})
        or exists (select 1 from user_works uw where uw.user_id = u.id and uw.work_id = ${ev.workId} and uw.status = 'want'))
      limit 500`);
    for (const r of rows.rows) await bot.notify(r.tg_id, `«${ev.title}» из твоего «Хочу» — в зале: ${when(ev.startsAt)}, ${ev.place}`, `event-${ev.id}`);
  });

  // ── Сериалы: 60 дней без отметок — тихо на паузу ──
  await jobs.work('series.autopause', async () => {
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

  // ── Модерация ──
  await jobs.work('moderation.dating-profile', async ({ userId }) => {
    const p = await db.query.datingProfiles.findFirst({ where: eq(datingProfiles.userId, str(userId)) });
    const u = await db.query.users.findFirst({ where: eq(users.id, str(userId)) });
    if (p && u) await admin.askDating(u.id, `${u.name}, ${p.birthYear ?? '?'}\n«${p.phrase ?? ''}»\n${p.about ?? ''}\nИщет: ${(p.lookingFor ?? []).join(', ')}`);
  });

  await jobs.work('moderation.report', async ({ reportId }) => {
    const r = await db.query.reports.findFirst({ where: eq(reports.id, str(reportId)) });
    if (r) await admin.askReport(r.id, `${r.targetType} ${r.targetId}\n${r.reason}`);
  });

  await jobs.work('dating.mutual', async ({ a, b }) => {
    for (const [me, other] of [[a, b], [b, a]] as const) {
      const tg = await tgIdOf(str(me));
      const o = await db.query.users.findFirst({ where: eq(users.id, str(other)) });
      if (tg && o) await bot.notify(tg, `Взаимно: ${o.name}. Посмотрите, на какой показ вы оба хотите`, `match-${other}`);
    }
  });

  // ── Аккаунт ──
  await jobs.work('account.purge', async ({ userId }) => {
    const u = await db.query.users.findFirst({ where: eq(users.id, str(userId)) });
    if (u?.deletedAt && Date.now() - u.deletedAt.getTime() >= 29 * 86_400_000) {
      await db.delete(users).where(eq(users.id, u.id)); // всё остальное удаляется каскадом
    }
  });

  await jobs.work('account.export', async ({ userId }) => {
    const u = await db.query.users.findFirst({ where: and(eq(users.id, str(userId)), isNull(users.deletedAt)) });
    if (!u) return;
    const rows = await db.execute<{ title: string; year: number | null; watched_on: string | null; rating2: number | null; rewatch: boolean; review: string | null }>(sql`
      select w.original_title as title, w.year, e.watched_on, e.rating2, e.rewatch, r.body as review
      from entries e join works w on w.id = e.work_id left join reviews r on r.entry_id = e.id
      where e.user_id = ${u.id} order by e.watched_on nulls first`);
    const q = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const csv = ['Name,Year,Watched Date,Rating,Rewatch,Review']
      .concat(rows.rows.map((r) => [q(r.title), r.year ?? '', r.watched_on ?? '', r.rating2 == null ? '' : r.rating2 / 2, r.rewatch ? 'Yes' : '', q(r.review)].join(',')))
      .join('\n');
    const { InputFile } = await import('grammy');
    await bot.bot.api.sendDocument(u.tgId, new InputFile(Buffer.from(csv, 'utf8'), 'kinokubrik-diary.csv'), {
      caption: 'Твой дневник. Формат похож на экспорт Letterboxd',
    });
  });

  // ── Автосбор афиши из каналов организаторов ──
  await jobs.work('sources.poll', async ({ channel }) => {
    if (!ai) return;
    const list = await db.query.eventSources.findMany({ where: channel ? eq(eventSources.channel, str(channel)) : eq(eventSources.enabled, true) });
    for (const src of list) {
      const r = await pollSource(db, ai, src);
      if (r.publishedIds.length) for (const id of r.publishedIds) await jobs.send('events.big-screen', { eventId: id });
      if (r.reviewIds.length) await admin.askEvents(r.reviewIds, `Из канала @${src.channel}: ${r.reviewIds.length} сеансов (проверь и одобри)`);
      if (r.error && src.failures + 1 >= MAX_FAILURES) await admin.notifyText(`@${src.channel}: ${MAX_FAILURES} ошибок подряд (${r.error}) — канал выключен. Включить: /source_on ${src.channel}`);
      await new Promise((ok) => setTimeout(ok, 2000)); // вежливо: не чаще запроса в 2 секунды
    }
  });

  // Расписание (по Ташкенту).
  await jobs.schedule('series.autopause', '15 4 * * *');
  await jobs.schedule('sources.poll', '7 * * * *'); // раз в час, в :07
}
