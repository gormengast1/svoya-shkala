import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { tmdbKept } from '../db/schema.ts';
import { AFISHA, cinemaDay, filmPage, parseCity, parseFilm, type Afisha, type ShownFilm } from '../domain/cinema.ts';
import { bestMatch } from '../import/matching.ts';
import type { Jobs } from '../jobs/queue.ts';
import type { TmdbClient } from './tmdb.ts';

// Афиша Ташкента с goldenpages.uz: перепечатка в интернете там разрешена с активной ссылкой на сайт,
// robots.txt эти страницы не закрывает. Ходим редко и по одной странице, ответ один на всех.
const KEY = 'afisha';
const TRIED = 'afisha.tried';
const FRESH = 6 * 3600_000; // цены и время за день иногда меняют
const AGAIN = 30 * 60_000; // сайт лежит или сменил вёрстку: чаще не стучимся
const PAUSE = 400;
const FILMS_MAX = 80;

export type Site = (url: string) => Promise<string>;
export const createSite = (fetchImpl: typeof fetch = fetch): Site => async (url) => {
  const res = await fetchImpl(url, { headers: { accept: 'text/html', 'accept-language': 'ru', 'user-agent': 'film-diary-app/1.0' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Афиша ответила ${res.status}`);
  return res.text();
};

const read = (db: Db, key: string) => db.query.tmdbKept.findFirst({ where: eq(tmdbKept.key, key) });
const write = (db: Db, key: string, data: unknown) =>
  db.insert(tmdbKept).values({ key, data }).onConflictDoUpdate({ target: tmdbKept.key, set: { data, at: new Date() } });

// Что показать сейчас. Вчерашнее расписание сегодняшним не называем
export async function afishaNow(db: Db, jobs: Jobs): Promise<{ day: string; at: string | null; films: ShownFilm[]; updating: boolean }> {
  const day = cinemaDay();
  const [row, tried] = await Promise.all([read(db, KEY), read(db, TRIED)]);
  const a = row?.data as Afisha | undefined;
  const today = a?.day === day;
  const wait = !!tried && Date.now() - tried.at.getTime() < AGAIN;
  if ((!today || Date.now() - row!.at.getTime() > FRESH) && !wait) await jobs.send('afisha.refresh', {}, { singletonKey: 'now' });
  // обход идёт минуту-две, пока ждём, дальше честно говорим, что расписания нет
  const busy = !tried || !wait || Date.now() - tried.at.getTime() < 150_000;
  return { day, at: today ? row!.at.toISOString() : null, films: today ? a!.films : [], updating: !today && busy };
}

export async function refreshAfisha(db: Db, tmdb: TmdbClient, site: Site, until: number, pause = PAUSE): Promise<void> {
  await write(db, TRIED, {});
  const day = cinemaDay();
  const city = parseCity(await site(AFISHA));
  if (!city.films.length || !city.places.length) throw new Error('Афиша: на странице города нет фильмов или кинотеатров');
  const old = new Map(((await read(db, KEY))?.data as Afisha | undefined)?.films.map((f) => [f.id, f]));
  const films: ShownFilm[] = [];
  const list = city.films.slice(0, FILMS_MAX);
  let failed = 0;
  for (const id of list) {
    if (Date.now() > until) throw new Error('Афиша: не успели обойти фильмы');
    await new Promise((r) => setTimeout(r, pause));
    const f = await site(filmPage(id)).then((html) => parseFilm(id, html, city.places)).catch(() => null);
    if (!f) failed++;
    else if (f.places.length) films.push({ ...f, ...(await inTmdb(tmdb, f, old.get(id))) });
  }
  // Половина страниц не прочиталась: неполная афиша хуже прежней
  if (!films.length || failed * 4 > list.length) throw new Error(`Афиша: не прочитали страниц ${failed}, с сеансами фильмов ${films.length}`);
  await write(db, KEY, { day, films } satisfies Afisha);
}

type Named = Pick<ShownFilm, 'title' | 'original' | 'year'>;
async function inTmdb(tmdb: TmdbClient, f: Named, was?: ShownFilm): Promise<{ tmdbId: number | null; poster: string | null }> {
  if (was?.tmdbId && was.poster) return { tmdbId: was.tmdbId, poster: was.poster };
  // год на афише бывает годом проката, поэтому ищем без него, а сверяем с ним
  for (const name of new Set([f.original, f.title])) {
    if (!name) continue;
    const found = await tmdb.searchMovie(name, null, 'ru-RU').catch(() => []);
    const c = bestMatch(name, f.year, found.filter((x) => x.year == null || f.year == null || Math.abs(x.year - f.year) <= 1))?.candidate;
    if (c) return { tmdbId: Number(c.id), poster: c.posterPath ?? null };
  }
  return { tmdbId: null, poster: null };
}
