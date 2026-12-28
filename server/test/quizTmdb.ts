import type { Known, TmdbClient } from '../src/services/tmdb.ts';

// Заменитель TMDB для квиза: 340 придуманных фильмов
export function quizTmdb(onAsk = () => {}): TmdbClient {
  const film = (id: number, origin: string, en: boolean): Known => ({
    id, title: en ? `F${id}` : `К${id}`, release_date: `${1950 + (id % 70)}-01-01`, original_language: origin, genre_ids: [id % 5, 10 + (id % 3)], poster_path: `/p${id}.jpg`, backdrop_path: `/main${id}.jpg`, vote_average: 5 + (id % 40) / 10,
  });
  return {
    top: async ({ page, origin }: { page: number; origin?: string }, lang: string) => (onAsk(), Array.from({ length: 20 }, (_, i) => film((origin ? 1000 : 0) + page * 20 + i, origin ?? 'en', lang === 'en-US'))),
    stills: async (id: number) => (onAsk(), id % 7 === 0 ? [`/main${id}.jpg`] : [`/main${id}.jpg`, `/s${id}a.jpg`, `/s${id}b.jpg`]),
    movie: async (id: number, lang: string) => (onAsk(), { credits: { crew: [{ job: 'Director', name: `${lang === 'en-US' ? 'Dir' : 'Реж'} ${id % 30}` }, ...(id % 11 === 0 ? [{ job: 'Director', name: 'Второй' }] : [])] } }),
  } as unknown as TmdbClient;
}
