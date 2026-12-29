import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { requireUser } from '../app.ts';
import { HOT, hotKey } from '../domain/hotBooks.ts';
import { afishaNow } from '../services/cinema.ts';
import { mineAmong } from '../services/filmFacts.ts';
import { hotFound } from '../services/hotBooks.ts';

// Что идёт в кино и что читают сейчас
export async function nowRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  app.get('/afisha', async (req) => {
    const userId = requireUser(req);
    const a = await afishaNow(db, jobs);
    const ids = a.films.flatMap((f) => f.tmdbId ?? []);
    if (!ids.length) return { ...a, films: a.films.map((f) => ({ ...f, want: false, seen: false })) };
    const [want, seen] = await Promise.all([
      db.execute<{ id: number }>(sql`select w.tmdb_id as id from user_works u join works w on w.id = u.work_id
        where u.user_id = ${userId} and u.status = 'want' and w.kind = 'film' and w.tmdb_id in (${sql.join(ids.map((i) => sql`${i}::int`), sql`, `)})`),
      mineAmong(db, userId, ids),
    ]);
    const wanted = new Set(want.rows.map((r) => r.id));
    return { ...a, films: a.films.map((f) => ({ ...f, want: !!f.tmdbId && wanted.has(f.tmdbId), seen: !!f.tmdbId && seen.has(f.tmdbId) })) };
  });

  app.get('/books/hot', async (req) => {
    requireUser(req);
    const found = await hotFound(db, jobs);
    return {
      lists: HOT.map((l) => ({
        ...l,
        books: l.books.map((b) => ({ title: req.lang === 'uz' && b.uz ? b.uz : b.title, author: b.author, place: b.place, refs: found[hotKey(b)]?.refs ?? null, poster: found[hotKey(b)]?.cover ?? null })),
      })),
    };
  });
}
