import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { shownTitle } from '../services/titles.ts';
import { toss } from '../services/trash.ts';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import type { Db } from '../db/client.ts';
import { bookNotes, covers, progressEvents, userWorks, works, workTexts } from '../db/schema.ts';
import { goalOf } from './bookNotes.ts';
import { perPage, sameBook } from '../domain/books.ts';
import { FELT, FELT_PEOPLE, feltOk } from '../domain/felt.ts';
import { fromRating2 } from '../services/scaleStore.ts';

const STATUS = ['want', 'in_progress', 'paused', 'dropped', 'done'] as const;
const MAX_PAGES = 10_000;
const START_JUMP = 100;
const OWN_PER_DAY = 100;
const MAX_MINUTES = 720;
const COVERS_PER_DAY = 50;
const COVER_BYTES = 400_000;

// Книга, которую человек добавил сам, видна только ему: общий каталог без проверки не пополняем
export const visibleTo = (userId: string) => or(isNull(works.addedBy), eq(works.addedBy, userId));

async function bookOf(db: Db, userId: string, id: string) {
  const w = await db.query.works.findFirst({ where: and(eq(works.id, id), eq(works.kind, 'book'), visibleTo(userId)) });
  if (!w) throw new ApiError(404, 'work', 'Не нашли эту книгу');
  return w;
}

const idParam = (req: { params: unknown }) => z.object({ id: z.string().uuid() }).parse(req.params).id;
const dayAgo = () => new Date(Date.now() - 86_400_000);

export async function bookRoutes(app: FastifyInstance, { db, books, jobs, fault }: Deps) {
  // Поиск книг в чужих базах. Свой каталог отдаёт /search, строки с теми же книгами клиент не повторяет.
  app.get('/books/search', async (req) => {
    requireUser(req);
    const { q } = z.object({ q: z.string().trim().min(2).max(200) }).parse(req.query);
    const r = await books.search(q);
    for (const f of r.failed) {
      req.log.warn({ source: f.source }, 'Источник книг не ответил');
      await fault?.({ side: 'source', where: f.source, error: f.error });
    }
    return {
      items: r.items.map(({ refs, title, authors, year, pages, cover }) => ({ refs, title, authors, year, pages, poster: cover })),
      partial: r.failed.length > 0,
    };
  });

  // Книга из чужой базы попадает в наш каталог при первом открытии.
  app.post('/books', async (req) => {
    requireUser(req);
    const refs = z
      .object({ google: z.string().regex(/^[\w-]{1,40}$/).optional(), openlibrary: z.string().regex(/^OL\d{1,12}W$/).optional(), fantlab: z.number().int().positive().max(2 ** 31 - 1).optional() })
      .refine((r) => r.google || r.openlibrary || r.fantlab)
      .parse(req.body);
    const known = () =>
      db.query.works.findFirst({
        where: and(eq(works.kind, 'book'), or(
          refs.google ? eq(works.googleBooksId, refs.google) : undefined,
          refs.openlibrary ? eq(works.openLibraryId, refs.openlibrary) : undefined,
          refs.fantlab ? eq(works.fantlabId, refs.fantlab) : undefined,
        )),
      });
    const old = await known();
    if (old) return { id: old.id };

    const b = await books.get(refs);
    if (!b) throw new ApiError(404, 'work', 'Не нашли эту книгу');
    // та же книга в другом издании: второй карточки не заводим
    const twins = await db.query.works.findMany({ where: and(eq(works.kind, 'book'), isNull(works.addedBy), sql`lower(${works.originalTitle}) = lower(${b.title})`), limit: 20 });
    const twin = twins.find((w) => sameBook({ title: w.originalTitle, authors: w.directors ?? [] }, b));
    if (twin) {
      await db
        .update(works)
        .set({
          googleBooksId: twin.googleBooksId ?? b.refs.google ?? null, openLibraryId: twin.openLibraryId ?? b.refs.openlibrary ?? null, fantlabId: twin.fantlabId ?? b.refs.fantlab ?? null,
          posterPath: twin.posterPath ?? b.cover, pages: twin.pages ?? b.pages,
        })
        .where(eq(works.id, twin.id));
      return { id: twin.id };
    }

    const [w] = await db
      .insert(works)
      .values({
        kind: 'book', originalTitle: b.title, year: b.year, pages: b.pages, directors: b.authors, posterPath: b.cover, refreshedAt: new Date(),
        googleBooksId: b.refs.google ?? null, openLibraryId: b.refs.openlibrary ?? null, fantlabId: b.refs.fantlab ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: works.id });
    if (!w) return { id: (await known())!.id }; // двое открыли одновременно
    await db.insert(workTexts).values({ workId: w.id, lang: 'ru', title: b.title, overview: b.overview, source: 'google' }).onConflictDoNothing();
    return { id: w.id };
  });

  // Своя книга: для изданий, которых нет нигде.
  app.post('/books/own', async (req, reply) => {
    const userId = requireUser(req);
    const b = z
      .object({ title: z.string().trim().min(1).max(200), author: z.string().trim().max(200).default(''), pages: z.number().int().min(1).max(MAX_PAGES).nullable().default(null) })
      .parse(req.body);
    const authors = b.author.split(',').map((x) => x.trim()).filter(Boolean);
    const mine = await db.query.works.findMany({ where: and(eq(works.kind, 'book'), eq(works.addedBy, userId), sql`lower(${works.originalTitle}) = lower(${b.title})`) });
    const twin = mine.find((w) => sameBook({ title: w.originalTitle, authors: w.directors ?? [] }, { title: b.title, authors }));
    if (twin) return { id: twin.id };
    if ((await db.$count(works, and(eq(works.addedBy, userId), gt(works.createdAt, dayAgo())))) >= OWN_PER_DAY) throw new ApiError(429, 'too-many', 'На сегодня книг хватит, продолжи завтра');
    const [w] = await db.insert(works).values({ kind: 'book', originalTitle: b.title, directors: authors, pages: b.pages, addedBy: userId }).returning({ id: works.id });
    return reply.status(201).send({ id: w!.id });
  });

  // Вся полка разом: в телефоне её раскладывают по статусам, годам и дням.
  // dones — когда дочитывал, began — с какого дня отмечает страницы в этом чтении.
  app.get('/me/books', async (req) => {
    const userId = requireUser(req);
    const r = await db.execute<{ rating2: number | null; poster: string | null; painted: boolean }>(sql`
      select w.id, ${shownTitle(req.lang, 'w')} as title, w.year, w.directors, coalesce(u.custom_poster, w.poster_path) as poster,
        u.status, coalesce(u.progress, 0) as page, coalesce(u.pages, w.pages) as pages, l.rating2, coalesce(l.liked, false) as liked,
        f.dones, g.began, u.felt, u.next_at is not null and u.status = 'want' as next, s.colours as spine, s.poster is not null as painted
      from user_works u
      join works w on w.id = u.work_id and w.kind = 'book'
      left join lateral (
        select (array_agg(e.rating2 order by e.watched_on desc nulls last, e.created_at desc) filter (where e.rating2 is not null))[1] as rating2, bool_or(e.liked) as liked
        from entries e where e.user_id = u.user_id and e.work_id = w.id
      ) l on true
      left join lateral (
        select coalesce(array_agg(to_char(x.d, 'YYYY-MM-DD') order by x.d), '{}') as dones
        from (select distinct e.watched_on as d from entries e where e.user_id = u.user_id and e.work_id = w.id and e.watched_on is not null and e.unfinished_at_min is null) x
      ) f on true
      left join lateral (
        select to_char(min((p.at at time zone 'Asia/Tashkent')::date), 'YYYY-MM-DD') as began
        from progress_events p where p.user_id = u.user_id and p.work_id = w.id and p.amount > 0
          and (p.at at time zone 'Asia/Tashkent')::date > coalesce(f.dones[cardinality(f.dones) - (case when u.status = 'done' then 1 else 0 end)]::date, '0001-01-01')
      ) g on true
      left join cover_spines s on s.poster = coalesce(u.custom_poster, w.poster_path)
      where u.user_id = ${userId}
      order by (case when u.status = 'want' then u.next_at end) desc nulls last, u.updated_at desc, w.id
      limit 3000`);
    const [goal, notes, speed] = await Promise.all([goalOf(db, userId), db.$count(bookNotes, eq(bookNotes.userId, userId)), speedOf(db, userId)]);
    const painting = r.rows.filter((b) => b.poster && !b.painted).length;
    if (painting) await jobs.send('catalog.spines', { userId }, { singletonKey: userId });
    return { items: r.rows.map(({ rating2, painted: _, ...b }) => ({ ...b, rating: fromRating2(rating2) })), goal, notes, speed, painting };
  });

  // Полка, страница и число страниц в своём издании. Меняем только то, что прислали.
  app.put('/me/books/:id', async (req) => {
    const userId = requireUser(req);
    const id = idParam(req);
    const b = z
      .object({ status: z.enum(STATUS).optional(), page: z.number().int().min(0).max(MAX_PAGES).optional(), pages: z.number().int().min(1).max(MAX_PAGES).optional(),
        minutes: z.number().int().min(1).max(MAX_MINUTES).optional() })
      .parse(req.body);
    const work = await bookOf(db, userId, id);
    return db.transaction(async (tx) => {
      const [now] = await tx.select().from(userWorks).where(and(eq(userWorks.userId, userId), eq(userWorks.workId, id))).for('update');
      const pages = b.pages ?? now?.pages ?? work.pages;
      const was = now?.progress ?? 0;
      const page = Math.min(b.page ?? was, pages ?? MAX_PAGES);
      const status = b.status ?? (b.page != null ? 'in_progress' : (now?.status ?? 'want'));
      const set = { status, progress: page, progressUnit: 'pages', pages: b.pages ?? now?.pages ?? null, updatedAt: new Date(), ...(status !== 'want' && { nextAt: null }) };
      await tx.insert(userWorks).values({ userId, workId: id, ...set }).onConflictDoUpdate({ target: [userWorks.userId, userWorks.workId], set });
      // Большой скачок с нуля значит, что книгу начали до приложения: это место, где человек
      // сейчас, а не темп. Перечитывание с начала тоже не темп.
      if (b.page != null && page > was && !(was === 0 && page > START_JUMP)) {
        await tx.insert(progressEvents).values({ userId, workId: id, amount: page - was, minutes: b.minutes ?? null });
      }
      // Назад — это отмена или опечатка: вычитаем не больше, чем засчитали сегодня.
      if (b.page != null && page < was && now?.status !== 'done') {
        const r = await tx.execute<{ n: number }>(sql`
          select coalesce(sum(amount), 0)::int as n from progress_events
          where user_id = ${userId} and work_id = ${id}
            and (at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date`);
        const back = Math.min(was - page, r.rows[0]?.n ?? 0);
        // отменили последнюю отметку целиком: убираем и её, вместе с засечённым временем
        const same = back > 0 && (await tx.execute(sql`
          delete from progress_events where id = (select id from progress_events where user_id = ${userId} and work_id = ${id} order by at desc, id limit 1)
            and amount = ${back} and (at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date returning id`)).rows.length;
        if (back > 0 && !same) await tx.insert(progressEvents).values({ userId, workId: id, amount: -back });
      }
      return { status, page, pages };
    });
  });

  // Какой была книга и стоит ли она первой на полке «Дальше». Порядок по времени от этого не меняется
  app.patch('/me/books/:id', async (req) => {
    const userId = requireUser(req);
    const id = idParam(req);
    const b = z.object({ felt: z.array(z.enum(FELT)).refine(feltOk).optional(), next: z.boolean().optional() }).parse(req.body);
    const set = { ...(b.felt && { felt: b.felt.length ? b.felt : null }), ...(b.next != null && { nextAt: b.next ? new Date() : null }) };
    if (!Object.keys(set).length) return { ok: true };
    const r = await db.update(userWorks).set(set).where(and(eq(userWorks.userId, userId), eq(userWorks.workId, id), sql`exists (select 1 from works w where w.id = user_works.work_id and w.kind = 'book')`)).returning({ id: userWorks.workId });
    if (!r.length) throw new ApiError(404, 'work', 'Не нашли эту книгу');
    return { ok: true };
  });

  app.delete('/me/books/:id', async (req) => {
    const userId = requireUser(req);
    const id = idParam(req);
    return db.transaction(async (tx) => {
      const [b] = (await tx.execute<{ book: object }>(sql`delete from user_works u where u.user_id = ${userId} and u.work_id = ${id} returning to_jsonb(u) as book`)).rows;
      const pages = (await tx.execute<{ p: object }>(sql`delete from progress_events p where p.user_id = ${userId} and p.work_id = ${id} returning to_jsonb(p) as p`)).rows.map((x) => x.p);
      return { ok: true, trash: b ? await toss(tx, userId, 'book', id, { book: b.book, pages }) : null };
    });
  });

  // Своё фото обложки: телефон сжимает его до 480 точек в ширину, здесь только проверяем.
  app.post('/me/books/:id/cover', async (req) => {
    const userId = requireUser(req);
    const id = idParam(req);
    await bookOf(db, userId, id);
    const file = await req.file();
    const data = await file?.toBuffer();
    if (!data?.length || data.length > COVER_BYTES || !(data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)) {
      throw new ApiError(400, 'cover', 'Не получилось прочитать фото. Попробуй другое');
    }
    if ((await db.$count(covers, and(eq(covers.userId, userId), gt(covers.createdAt, dayAgo())))) >= COVERS_PER_DAY) throw new ApiError(429, 'too-many', 'На сегодня фото хватит, продолжи завтра');
    const poster = await db.transaction(async (tx) => {
      await tx.delete(covers).where(and(eq(covers.userId, userId), eq(covers.workId, id)));
      const [c] = await tx.insert(covers).values({ userId, workId: id, data }).returning({ id: covers.id });
      const url = `/v1/covers/${c!.id}`;
      await tx
        .insert(userWorks)
        .values({ userId, workId: id, status: 'want', customPoster: url })
        .onConflictDoUpdate({ target: [userWorks.userId, userWorks.workId], set: { customPoster: url } });
      return url;
    });
    return { poster };
  });

  app.delete('/me/books/:id/cover', async (req) => {
    const userId = requireUser(req);
    const id = idParam(req);
    await db.delete(covers).where(and(eq(covers.userId, userId), eq(covers.workId, id)));
    await db.update(userWorks).set({ customPoster: null }).where(and(eq(userWorks.userId, userId), eq(userWorks.workId, id)));
    return { ok: true };
  });

  // Картинка для <img>: заголовок входа браузер туда не поставит, поэтому пускает случайный номер в адресе.
  app.get('/covers/:id', async (req, reply) => {
    const c = await db.query.covers.findFirst({ where: eq(covers.id, idParam(req)) });
    if (!c) throw new ApiError(404, 'cover', 'Фото не найдено');
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'private, max-age=31536000, immutable')
      .header('x-content-type-options', 'nosniff')
      .send(c.data);
  });
}

// Своя скорость за полгода: только отметки, где человек засекал время
async function speedOf(db: Db, userId: string) {
  const r = await db.execute<{ pages: number; minutes: number }>(sql`
    select coalesce(sum(amount), 0)::int as pages, coalesce(sum(minutes), 0)::int as minutes from progress_events
    where user_id = ${userId} and minutes is not null and amount > 0 and at > now() - interval '180 days'`);
  return perPage(r.rows[0]!.pages, r.rows[0]!.minutes);
}

const JOURNAL = 60;
// Что карточка показывает о чтении: полка, страница, страницы за последние семь дней по Ташкенту,
// журнал по дням и какими словами книгу назвали другие
export async function readingOf(db: Db, userId: string, workId: string) {
  const [u, week, days, felt, speed] = await Promise.all([
    db.query.userWorks.findFirst({ where: and(eq(userWorks.userId, userId), eq(userWorks.workId, workId)) }),
    db.execute<{ n: number }>(sql`
      select greatest(0, coalesce(sum(p.amount), 0))::int as n
      from generate_series((now() at time zone 'Asia/Tashkent')::date - 6, (now() at time zone 'Asia/Tashkent')::date, interval '1 day') d
      left join progress_events p on p.user_id = ${userId} and p.work_id = ${workId} and (p.at at time zone 'Asia/Tashkent')::date = d::date
      group by d order by d`),
    db.execute<{ day: string; pages: number; minutes: number | null }>(sql`
      select to_char((at at time zone 'Asia/Tashkent')::date, 'YYYY-MM-DD') as day, sum(amount)::int as pages, sum(minutes)::int as minutes
      from progress_events where user_id = ${userId} and work_id = ${workId}
      group by 1 having sum(amount) > 0 order by 1 desc limit ${JOURNAL}`),
    db.execute<{ people: number; top: string[] | null }>(sql`
      with f as (select x.word, u.user_id from user_works u join users p on p.id = u.user_id and p.deleted_at is null, unnest(u.felt) x(word) where u.work_id = ${workId}
        and not exists (select 1 from entries e where e.user_id = u.user_id and e.work_id = u.work_id and e.hidden))
      select (select count(distinct user_id) from f)::int as people,
        (select array_agg(word order by n desc, word) from (select word, count(*) as n from f group by word having count(*) > 1 order by n desc, word limit 3) t) as top`),
    speedOf(db, userId),
  ]);
  const said = felt.rows[0]!;
  return {
    status: u?.status ?? null, page: u?.progress ?? 0, pages: u?.pages ?? null, cover: u?.customPoster ?? null, week: week.rows.map((x) => x.n),
    days: days.rows, felt: u?.felt ?? [], next: u?.status === 'want' && !!u.nextAt, speed, said: said.people >= FELT_PEOPLE ? (said.top ?? []) : [],
  };
}
