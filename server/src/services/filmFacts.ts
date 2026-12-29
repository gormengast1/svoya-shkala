import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { tmdbKept } from '../db/schema.ts';
import { filmFacts, personFacts, tvAsMovie, type FilmFacts, type PersonFacts, type TmdbFilm } from '../domain/filmFacts.ts';
import { fromRating2 } from './scaleStore.ts';
import type { Lang } from './titles.ts';
import type { TmdbClient } from './tmdb.ts';

const KEEP = 4000; // база бесплатная и маленькая: перебором страниц её не заполнить
const FRESH = 7 * 86_400_000; // сервисы и премьеры меняются, а каждое открытие спрашивать TMDB незачем
const TMDB_LANG: Record<Lang, string> = { ru: 'ru-RU', uz: 'ru-RU', en: 'en-US' };

// Спрашиваем раз в неделю. TMDB не ответил: показываем, что было
export async function kept<T>(db: Db, key: string, ask: () => Promise<T>, fresh = FRESH): Promise<T> {
  const old = await db.query.tmdbKept.findFirst({ where: eq(tmdbKept.key, key) });
  if (old && Date.now() - old.at.getTime() < fresh) return old.data as T;
  try {
    const data = await ask();
    await db.insert(tmdbKept).values({ key, data }).onConflictDoUpdate({ target: tmdbKept.key, set: { data, at: new Date() } });
    if (Math.random() < 0.02) await db.execute(sql`delete from tmdb_kept where key in (select key from tmdb_kept order by at desc offset ${KEEP})`).catch(() => {}); // чистка подождёт, карточка нет
    return data;
  } catch (e) {
    if (old) return old.data as T;
    throw e;
  }
}

export const factsOf = (db: Db, tmdb: TmdbClient, id: number, lang: Lang): Promise<FilmFacts> =>
  kept(db, `movie:${id}:${lang === 'en' ? 'en' : 'ru'}`, async () => {
    const m = await tmdb.facts(id, TMDB_LANG[lang]);
    const part = (m.belongs_to_collection as { id?: number } | null)?.id;
    // без серии карточка всё равно полная
    return filmFacts(m, lang === 'en' ? 'en' : 'ru', part ? await tmdb.collection(part, TMDB_LANG[lang]).catch(() => null) : null);
  });

export const seriesFactsOf = (db: Db, tmdb: TmdbClient, id: number, lang: Lang): Promise<FilmFacts> =>
  kept(db, `tv:${id}:${lang === 'en' ? 'en' : 'ru'}`, async () => filmFacts(tvAsMovie(await tmdb.tvFacts(id, TMDB_LANG[lang])), lang === 'en' ? 'en' : 'ru'));

export const personOf = (db: Db, tmdb: TmdbClient, id: number, lang: Lang): Promise<PersonFacts> =>
  kept(db, `person:${id}:${lang === 'en' ? 'en' : 'ru'}`, async () => personFacts(await tmdb.person(id, TMDB_LANG[lang])));

// Что из этих фильмов человек видел и как оценил
export async function mineAmong(db: Db, userId: string, ids: number[], kind: 'film' | 'series' = 'film'): Promise<Map<number, number | null>> {
  if (!ids.length) return new Map();
  const r = await db.execute<{ id: number; rating2: number | null }>(sql`
    select w.tmdb_id as id, (array_agg(e.rating2 order by e.watched_on desc nulls last, e.created_at desc) filter (where e.rating2 is not null and e.unfinished_at_min is null))[1] as rating2
    from entries e join works w on w.id = e.work_id
    where e.user_id = ${userId} and w.kind = ${kind} and w.tmdb_id in (${sql.join([...new Set(ids)].map((i) => sql`${i}::int`), sql`, `)}) group by w.tmdb_id`);
  return new Map(r.rows.map((x) => [x.id, fromRating2(x.rating2)]));
}
export const marked = <T extends TmdbFilm>(films: T[], mine: Map<number, number | null>) => films.map((f) => ({ ...f, seen: mine.has(f.tmdbId), rating: mine.get(f.tmdbId) ?? null }));
