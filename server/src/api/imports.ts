import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { unzipSync, strFromU8 } from 'fflate';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { importRows, imports, lists as listsTable, works, type MovedList } from '../db/schema.ts';
import { isLetterboxdFile, parseLetterboxd, parseLetterboxdLists, pickLetterboxdFiles } from '../import/letterboxd.ts';
import { visibleTo } from './books.ts';
import { parseGoodreads } from '../import/goodreads.ts';

const PER_DAY = 5; // переносов на человека
const MAX_ROWS = 20_000;
const MAX_CSV = 30_000_000; // байт после распаковки, на все файлы вместе: архив-бомбу не раскрываем

// Файл разбираем сразу (это быстро), а сопоставление с каталогом идёт в фоне:
// человек продолжает пользоваться приложением, по окончании бот пишет итог.
export async function importRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  app.post('/imports', async (req, reply) => {
    const userId = requireUser(req);
    const recent = await db.query.imports.findMany({ where: and(eq(imports.userId, userId), gt(imports.createdAt, new Date(Date.now() - 86_400_000))), columns: { status: true } });
    if (recent.some((i) => i.status === 'queued' || i.status === 'running')) throw new ApiError(409, 'busy', 'Прошлый файл ещё переносится. Дождись, пока закончится');
    if (recent.length >= PER_DAY) throw new ApiError(429, 'too-many', 'Сегодня уже было много переносов. Попробуй завтра');
    const file = await req.file();
    if (!file) throw new ApiError(400, 'file', 'Прикрепи файл экспорта');
    const buf = await file.toBuffer();
    const name = file.filename.toLowerCase();

    let source: 'letterboxd' | 'goodreads';
    let moved: MovedList[] = [];
    let rows: { title: string; year: number | null; payload: unknown }[];
    if (name.endsWith('.zip')) {
      source = 'letterboxd';
      let unpacked: Record<string, Uint8Array>;
      let size = 0;
      try {
        unpacked = unzipSync(new Uint8Array(buf), { filter: (f) => isLetterboxdFile(f.name) && (size += f.originalSize) <= MAX_CSV });
      } catch {
        throw new ApiError(400, 'bad-zip', 'Архив не открывается. Скачай экспорт из Letterboxd ещё раз и пришли его как есть');
      }
      if (size > MAX_CSV) throw new ApiError(400, 'too-big', 'Архив слишком большой. Проверь, что это экспорт Letterboxd');
      const texts = Object.fromEntries(Object.entries(unpacked).map(([p, d]) => [p, strFromU8(d)]));
      const files = pickLetterboxdFiles(texts);
      if (!files['diary.csv'] && !files['watched.csv']) {
        throw new ApiError(400, 'not-letterboxd', 'Это не похоже на экспорт Letterboxd: нет diary.csv и watched.csv');
      }
      const lists = parseLetterboxdLists(texts);
      moved = lists.map(({ films: _, ...l }) => l);
      rows = parseLetterboxd(files, lists).map((f) => ({ title: f.title, year: f.year, payload: f }));
    } else if (name.endsWith('.csv')) {
      source = 'goodreads';
      rows = parseGoodreads(buf.toString('utf8')).map((b) => ({ title: b.title, year: b.year, payload: b }));
      if (!rows.length) throw new ApiError(400, 'not-goodreads', 'В файле не нашлось книг. Нужен экспорт Goodreads (CSV)');
    } else {
      throw new ApiError(400, 'format', 'Нужен ZIP из Letterboxd или CSV из Goodreads');
    }

    if (rows.length > MAX_ROWS) throw new ApiError(400, 'too-big', `В файле больше ${MAX_ROWS} фильмов, столько перенести не получится`);

    const imp = await db.transaction(async (tx) => {
      const [i] = await tx.insert(imports).values({ userId, source, total: rows.length, status: 'queued', lists: moved }).returning();
      for (let k = 0; k < rows.length; k += 500) {
        await tx.insert(importRows).values(rows.slice(k, k + 500).map((r) => ({ importId: i!.id, ...r })));
      }
      return i!;
    });
    await jobs.send('import.run', { importId: imp.id });
    return reply.status(202).send({ id: imp.id, total: rows.length });
  });

  app.get('/imports/:id', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const imp = await db.query.imports.findFirst({ where: and(eq(imports.id, id), eq(imports.userId, userId)) });
    if (!imp) throw new ApiError(404, 'import', 'Импорт не найден');
    const notFound = await db.query.importRows.findMany({
      where: and(eq(importRows.importId, id), eq(importRows.status, 'not-found')),
      columns: { id: true, title: true, year: true },
      limit: 200,
    });
    return { ...imp, notFound };
  });

  // Перенесённые списки сначала видит только хозяин: в файле не сказано, какие из них были закрытыми.
  app.post('/imports/:id/lists/open', async (req) => {
    const userId = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const imp = await db.query.imports.findFirst({ where: and(eq(imports.id, id), eq(imports.userId, userId)) });
    if (!imp) throw new ApiError(404, 'import', 'Импорт не найден');
    const ids = imp.lists.flatMap((l) => (l.made && l.id ? [l.id] : []));
    if (ids.length) await db.update(listsTable).set({ hidden: false }).where(and(inArray(listsTable.id, ids), eq(listsTable.ownerId, userId)));
    return { ok: true };
  });

  // «Что не нашлось»: человек сам выбирает правильный фильм.
  app.patch('/imports/:id/rows/:rowId', async (req) => {
    const userId = requireUser(req);
    const p = z.object({ id: z.string().uuid(), rowId: z.string().uuid() }).parse(req.params);
    const { workId } = z.object({ workId: z.string().uuid() }).parse(req.body);
    const imp = await db.query.imports.findFirst({ where: and(eq(imports.id, p.id), eq(imports.userId, userId)) });
    if (!imp) throw new ApiError(404, 'import', 'Импорт не найден');
    const work = await db.query.works.findFirst({ where: and(eq(works.id, workId), visibleTo(userId)) });
    if (!work) throw new ApiError(404, 'work', 'Не нашли этот фильм или книгу');
    await db.update(importRows).set({ workId, status: 'fixed', confidence: 1 }).where(and(eq(importRows.id, p.rowId), eq(importRows.importId, p.id)));
    await jobs.send('import.apply-row', { rowId: p.rowId });
    return { ok: true };
  });
}
