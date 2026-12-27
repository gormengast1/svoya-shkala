import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { works } from '../db/schema.ts';
import { saveTexts } from './titles.ts';
import { directorsOf, type TmdbClient } from './tmdb.ts';

// Подробности фильма из ответа TMDB → строка works и названия на трёх языках.
interface Movie {
  title?: string; overview?: string; release_date?: string; runtime?: number; poster_path?: string; backdrop_path?: string | null;
  popularity?: number; vote_average?: number; vote_count?: number;
  genres?: { name: string }[];
  production_countries?: { iso_3166_1: string }[];
  credits?: { crew?: { job?: string; name?: string }[]; cast?: { name?: string }[] };
  keywords?: { keywords?: { name?: string }[] };
}

export async function saveDetails(db: Db, workId: string, m: Movie) {
  await db
    .update(works)
    .set({
      releaseDate: m.release_date || null,
      runtimeMin: m.runtime ?? null,
      posterPath: m.poster_path ?? null,
      backdropPath: m.backdrop_path ?? null,
      popularity: m.popularity ?? null,
      vote: m.vote_average ?? null,
      votes: m.vote_count ?? null,
      genres: m.genres?.map((g) => g.name),
      countries: m.production_countries?.map((c) => c.iso_3166_1),
      directors: directorsOf(m),
      actors: (m.credits?.cast ?? []).slice(0, 8).flatMap((c) => c.name || []),
      keywords: (m.keywords?.keywords ?? []).flatMap((k) => k.name || []),
      refreshedAt: new Date(),
    })
    .where(eq(works.id, workId));
  await saveTexts(db, workId, m);
}

export async function refreshOne(db: Db, tmdb: TmdbClient, workId: string, tmdbId: number) {
  try {
    await saveDetails(db, workId, await tmdb.movie(tmdbId));
  } catch (e) {
    // фильм из TMDB убрали: больше не спрашиваем
    if (!(e instanceof Error && e.message.startsWith('TMDB 404'))) throw e;
    await db.update(works).set({ keywords: [] }).where(eq(works.id, workId));
  }
}

// Фильмы года, о которых TMDB ещё не спрашивали подробно
export const undetailedOf = async (db: Db, userId: string, year: number) =>
  (await db
    .select({ id: works.id, tmdbId: works.tmdbId })
    .from(works)
    .where(and(
      eq(works.kind, 'film'), isNotNull(works.tmdbId), isNull(works.keywords),
      sql`works.id in (select work_id from entries where user_id = ${userId} and unfinished_at_min is null and watched_on between ${`${year}-01-01`} and ${`${year}-12-31`})`,
    ))) as { id: string; tmdbId: number }[];
