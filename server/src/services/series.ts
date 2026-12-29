import { and, eq, isNotNull, lt, or, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { episodes, works } from '../db/schema.ts';
import { saveTexts } from './titles.ts';
import type { TmdbClient } from './tmdb.ts';

interface Tv {
  name?: string; original_name?: string; overview?: string; first_air_date?: string; status?: string;
  poster_path?: string | null; backdrop_path?: string | null; popularity?: number; vote_average?: number; vote_count?: number;
  episode_run_time?: number[];
  genres?: { name: string }[]; origin_country?: string[]; created_by?: { name?: string }[];
  credits?: { cast?: { name?: string }[] }; keywords?: { results?: { name?: string }[] };
  seasons?: { season_number: number }[];
}

export const STALE = 20 * 3_600_000; // новые серии выходят раз в день, чаще спрашивать незачем
const PACK = 500; // серий в одном запросе к базе

const kinds = (tmdbId: number) => and(eq(works.kind, 'series'), eq(works.tmdbId, tmdbId));

// Сериал из TMDB в каталог, сразу со всеми сериями: без них карточка пустая
export async function addSeries(db: Db, tmdb: TmdbClient, tmdbId: number): Promise<string> {
  const old = await db.query.works.findFirst({ where: kinds(tmdbId) });
  if (old) return old.id;
  const m = (await tmdb.tv(tmdbId)) as Tv;
  await db.insert(works).values({ kind: 'series', tmdbId, originalTitle: m.original_name ?? m.name ?? '', year: m.first_air_date ? Number(m.first_air_date.slice(0, 4)) : null }).onConflictDoNothing();
  const id = (await db.query.works.findFirst({ where: kinds(tmdbId) }))!.id;
  await saveSeries(db, tmdb, id, tmdbId, m);
  return id;
}

export async function refreshSeries(db: Db, tmdb: TmdbClient, id: string, tmdbId: number) {
  try {
    await saveSeries(db, tmdb, id, tmdbId, (await tmdb.tv(tmdbId)) as Tv);
  } catch (e) {
    // сериал из TMDB убрали: оставляем что есть, спросим не раньше завтрашнего дня
    if (!(e instanceof Error && e.message.startsWith('TMDB 404'))) throw e;
    await db.update(works).set({ refreshedAt: new Date() }).where(eq(works.id, id));
  }
}

async function saveSeries(db: Db, tmdb: TmdbClient, id: string, tmdbId: number, m: Tv) {
  // нулевой сезон — рекламные ролики и вырезанное: в счёт серий он не идёт
  const numbers = (m.seasons ?? []).map((s) => s.season_number).filter((n) => n > 0);
  const [ru, en] = numbers.length
    ? await Promise.all([tmdb.seasons(tmdbId, numbers), tmdb.seasons(tmdbId, numbers, 'en-US').catch(() => [])])
    : [[], []];
  const english = new Map(en.flatMap((s) => (s.episodes ?? []).map((e) => [`${s.season_number}:${e.episode_number}`, e.name || null] as const)));
  const rows = ru.flatMap((s) => (s.episodes ?? []).map((e) => ({
    workId: id, season: s.season_number, number: e.episode_number, title: e.name || null, titleEn: english.get(`${s.season_number}:${e.episode_number}`) ?? null,
    airDate: e.air_date || null, runtimeMin: e.runtime || null,
  })));
  for (let i = 0; i < rows.length; i += PACK) {
    await db.insert(episodes).values(rows.slice(i, i + PACK)).onConflictDoUpdate({
      target: [episodes.workId, episodes.season, episodes.number],
      set: { title: sql`excluded.title`, titleEn: sql`coalesce(excluded.title_en, ${episodes.titleEn})`, airDate: sql`excluded.air_date`, runtimeMin: sql`excluded.runtime_min` },
    });
  }
  const long = rows.flatMap((r) => r.runtimeMin ?? []).sort((a, b) => a - b);
  await saveTexts(db, id, m);
  // refreshedAt последним: оборвалось посередине — в следующий раз спросим снова
  await db.update(works).set({
    releaseDate: m.first_air_date || null,
    runtimeMin: m.episode_run_time?.[0] ?? long[Math.floor(long.length / 2)] ?? null,
    ended: m.status === 'Ended' || m.status === 'Canceled',
    posterPath: m.poster_path ?? null, backdropPath: m.backdrop_path ?? null,
    popularity: m.popularity ?? null, vote: m.vote_average ?? null, votes: m.vote_count ?? null,
    genres: m.genres?.map((g) => g.name), countries: m.origin_country,
    directors: (m.created_by ?? []).flatMap((p) => p.name || []),
    actors: (m.credits?.cast ?? []).slice(0, 8).flatMap((c) => c.name || []),
    keywords: (m.keywords?.results ?? []).flatMap((k) => k.name || []),
    refreshedAt: new Date(),
  }).where(eq(works.id, id));
}

// Сериалы, которые кто-то смотрит или ждёт: раз в день узнаём о новых сериях
export const staleSeries = async (db: Db) =>
  (await db.select({ id: works.id, tmdbId: works.tmdbId }).from(works).where(and(
    eq(works.kind, 'series'), isNotNull(works.tmdbId), sql`works.ended is not true`,
    or(isNull(works.refreshedAt), lt(works.refreshedAt, new Date(Date.now() - STALE))),
    sql`exists (select 1 from user_works u where u.work_id = works.id and u.status in ('in_progress', 'waiting', 'paused'))`,
  ))) as { id: string; tmdbId: number }[];
