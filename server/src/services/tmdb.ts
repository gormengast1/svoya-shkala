import type { Candidate } from '../import/matching.ts';

// TMDB API v3 с токеном чтения (Bearer). На карточке нужна подпись «данные TMDB»,
// а у «где посмотреть» — «JustWatch».
const BASE = 'https://api.themoviedb.org/3';

export interface TmdbClient {
  searchMovie(query: string, year?: number | null, lang?: string): Promise<Candidate[]>;
  movie(id: number, lang?: string): Promise<Record<string, unknown>>;
  tv(id: number, lang?: string): Promise<Record<string, unknown>>;
  season(tvId: number, season: number, lang?: string): Promise<Record<string, unknown>>;
}

export function createTmdb(token: string, fetchImpl: typeof fetch = fetch): TmdbClient {
  async function get<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}`, accept: 'application/json' } });
    if (res.status === 429) throw new Error('TMDB: слишком много запросов, повторим позже');
    if (!res.ok) throw new Error(`TMDB ${res.status} на ${path}`);
    return (await res.json()) as T;
  }

  return {
    async searchMovie(query, year, lang = 'ru-RU') {
      const r = await get<{ results: { id: number; title: string; original_title: string; release_date?: string; popularity: number }[] }>(
        '/search/movie',
        { query, year: year ?? undefined, language: lang },
      );
      return r.results.map((m) => ({
        id: String(m.id),
        title: m.title,
        originalTitle: m.original_title,
        year: m.release_date ? Number(m.release_date.slice(0, 4)) : null,
        popularity: m.popularity,
      }));
    },
    movie: (id, lang = 'ru-RU') =>
      get(`/movie/${id}`, { language: lang, append_to_response: 'credits,keywords,videos,watch/providers,release_dates' }),
    tv: (id, lang = 'ru-RU') => get(`/tv/${id}`, { language: lang, append_to_response: 'credits,keywords,watch/providers' }),
    season: (tvId, season, lang = 'ru-RU') => get(`/tv/${tvId}/season/${season}`, { language: lang }),
  };
}
