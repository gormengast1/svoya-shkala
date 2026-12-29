import type { Candidate } from '../import/matching.ts';

// TMDB API v3. Подходит и короткий «Ключ API», и длинный токен чтения (Bearer). На карточке нужна подпись «данные TMDB»,
// а у «где посмотреть» — «JustWatch».
const BASE = 'https://api.themoviedb.org/3';

export interface TmdbClient {
  searchMovie(query: string, year?: number | null, lang?: string): Promise<Candidate[]>;
  trending(lang?: string): Promise<Candidate[]>;
  movie(id: number, lang?: string): Promise<Record<string, unknown>>;
  facts(id: number, lang?: string): Promise<Record<string, unknown>>; // всё для карточки
  collection(id: number, lang?: string): Promise<Record<string, unknown>>;
  person(id: number, lang?: string): Promise<Record<string, unknown>>;
  top(q: { page: number; from: number; origin?: string }, lang?: string): Promise<Known[]>; // самые оценённые фильмы
  stills(id: number): Promise<string[]>; // кадры без надписей, самые удачные первыми
  tv(id: number, lang?: string): Promise<Record<string, unknown>>;
  searchTv(query: string, lang?: string): Promise<Candidate[]>;
  trendingTv(lang?: string): Promise<Candidate[]>;
  tvFacts(id: number, lang?: string): Promise<Record<string, unknown>>;
  seasons(tvId: number, seasons: number[], lang?: string): Promise<TvSeason[]>;
}

export interface Known {
  id: number;
  title: string;
  release_date?: string;
  original_language: string;
  genre_ids: number[];
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number;
}

export interface TvSeason {
  season_number: number;
  episodes?: { episode_number: number; name?: string; air_date?: string | null; runtime?: number | null }[];
}
interface FoundTv {
  results: { id: number; name: string; original_name: string; first_air_date?: string; popularity: number; poster_path?: string | null }[];
}
const SEASONS_AT_ONCE = 20; // больше TMDB в один ответ не складывает

const RETRIES = 4;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Сбой, который проходит сам: лимит запросов, ошибка на стороне TMDB, обрыв сети.
const passing = (status: number) => status === 429 || status >= 500;

export function createTmdb(token: string, fetchImpl: typeof fetch = fetch, pause: (ms: number) => Promise<unknown> = wait): TmdbClient {
  const short = /^[0-9a-f]{32}$/i.test(token); // короткий ключ TMDB принимает только в адресе
  const headers: Record<string, string> = short ? { accept: 'application/json' } : { accept: 'application/json', Authorization: `Bearer ${token}` };

  async function get<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    if (short) url.searchParams.set('api_key', token);
    for (let attempt = 0; ; attempt++) {
      let res: Response | null = null;
      let failure: unknown;
      try {
        res = await fetchImpl(url, {
          headers,
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) return (await res.json()) as T;
        failure = new Error(`TMDB ${res.status} на ${path}`);
      } catch (e) {
        failure = e;
      }
      if (attempt >= RETRIES || (res && !passing(res.status))) throw failure;
      // Retry-After от TMDB важнее нашей паузы: 0,5 → 1 → 2 → 4 секунды
      const asked = Number(res?.headers.get('retry-after')) * 1000;
      await pause(asked > 0 ? Math.min(asked, 30_000) : 500 * 2 ** attempt);
    }
  }

  interface Found {
    results: { id: number; title: string; original_title: string; release_date?: string; popularity: number; poster_path?: string | null }[];
  }
  const candidates = (r: Found): Candidate[] =>
    r.results.map((m) => ({
      id: String(m.id),
      title: m.title,
      originalTitle: m.original_title,
      year: m.release_date ? Number(m.release_date.slice(0, 4)) : null,
      popularity: m.popularity,
      posterPath: m.poster_path ?? null,
    }));
  const candidatesTv = (r: FoundTv) =>
    candidates({ results: r.results.map((m) => ({ ...m, title: m.name, original_title: m.original_name, release_date: m.first_air_date })) });

  return {
    searchMovie: async (query, year, lang = 'ru-RU') =>
      candidates(await get<Found>('/search/movie', { query, year: year ?? undefined, language: lang })),
    trending: async (lang = 'ru-RU') => candidates(await get<Found>('/trending/movie/week', { language: lang })),
    movie: (id, lang = 'ru-RU') =>
      get(`/movie/${id}`, { language: lang, append_to_response: 'credits,translations,keywords' }),
    facts: (id, lang = 'ru-RU') =>
      get(`/movie/${id}`, {
        language: lang,
        append_to_response: 'credits,videos,recommendations,release_dates,alternative_titles,external_ids,watch/providers',
        include_video_language: 'ru,en,null', // русский трейлер есть не у всех
      }),
    collection: (id, lang = 'ru-RU') => get(`/collection/${id}`, { language: lang }),
    person: (id, lang = 'ru-RU') => get(`/person/${id}`, { language: lang, append_to_response: 'movie_credits,translations' }),
    top: async ({ page, from, origin }, lang = 'ru-RU') =>
      (await get<{ results: Known[] }>('/discover/movie', { language: lang, page, sort_by: 'vote_count.desc', 'vote_count.gte': from, with_original_language: origin, include_adult: 'false' })).results,
    stills: async (id) =>
      // «null» у TMDB значит «на картинке нет текста»: иначе название стояло бы прямо на кадре
      (await get<{ backdrops: { file_path: string; iso_639_1: string | null; vote_average: number }[] }>(`/movie/${id}/images`, { include_image_language: 'null' })).backdrops
        .filter((b) => b.iso_639_1 == null).map((b) => b.file_path),
    tv: (id, lang = 'ru-RU') => get(`/tv/${id}`, { language: lang, append_to_response: 'credits,translations,keywords' }),
    searchTv: async (query, lang = 'ru-RU') => candidatesTv(await get<FoundTv>('/search/tv', { query, language: lang })),
    trendingTv: async (lang = 'ru-RU') => candidatesTv(await get<FoundTv>('/trending/tv/week', { language: lang })),
    tvFacts: (id, lang = 'ru-RU') =>
      get(`/tv/${id}`, {
        language: lang,
        append_to_response: 'credits,videos,recommendations,alternative_titles,external_ids,watch/providers',
        include_video_language: 'ru,en,null',
      }),
    seasons: async (tvId, numbers, lang = 'ru-RU') => {
      const out: TvSeason[] = [];
      for (let i = 0; i < numbers.length; i += SEASONS_AT_ONCE) {
        const part = numbers.slice(i, i + SEASONS_AT_ONCE);
        const r = await get<Record<string, TvSeason | undefined>>(`/tv/${tvId}`, { language: lang, append_to_response: part.map((n) => `season/${n}`).join(',') });
        out.push(...part.flatMap((n) => r[`season/${n}`] ?? []));
      }
      return out;
    },
  };
}

// Режиссёры из credits: у фильма их бывает двое и больше.
export function directorsOf(m: { credits?: { crew?: { job?: string; name?: string }[] } }): string[] {
  const names = (m.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.name).map((c) => c.name!);
  return [...new Set(names)];
}
