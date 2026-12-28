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
  tv(id: number, lang?: string): Promise<Record<string, unknown>>;
  season(tvId: number, season: number, lang?: string): Promise<Record<string, unknown>>;
}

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
    tv: (id, lang = 'ru-RU') => get(`/tv/${id}`, { language: lang, append_to_response: 'credits,keywords,watch/providers' }),
    season: (tvId, season, lang = 'ru-RU') => get(`/tv/${tvId}/season/${season}`, { language: lang }),
  };
}

// Режиссёры из credits: у фильма их бывает двое и больше.
export function directorsOf(m: { credits?: { crew?: { job?: string; name?: string }[] } }): string[] {
  const names = (m.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.name).map((c) => c.name!);
  return [...new Set(names)];
}
