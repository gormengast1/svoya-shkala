import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { quizzes } from '../db/schema.ts';
import { filmOf, rivalPair, rivals, shuffled, type PoolFilm, type Question } from '../domain/quiz.ts';
import { directorsOf, type Known, type TmdbClient } from './tmdb.ts';

const AGAIN = 60; // столько дней фильм не возвращается ни вопросом, ни вариантом
// Кроме самых известных фильмов мира каждый день берём известные фильмы одной страны
const ORIGINS = ['ru', 'fr', 'it', 'ja', 'ko', 'es', 'de'] as const;

const yearOf = (m: Known) => (m.release_date ? Number(m.release_date.slice(0, 4)) : null);

async function films(tmdb: TmdbClient, q: { page: number; from: number; origin?: string }): Promise<PoolFilm[]> {
  const [ru, en] = await Promise.all([tmdb.top(q, 'ru-RU'), tmdb.top(q, 'en-US')]);
  const names = new Map(en.map((m) => [m.id, m.title]));
  return ru.filter((m) => m.poster_path && names.has(m.id)).map((m) => ({
    id: m.id, ru: m.title, en: names.get(m.id)!, year: yearOf(m), poster: m.poster_path, origin: m.original_language, genres: m.genre_ids, rating: Math.round(m.vote_average * 10) / 10, still: m.backdrop_path,
  }));
}

export async function makeQuiz(tmdb: TmdbClient, used: ReadonlySet<number>, rand: () => number = Math.random): Promise<Question[]> {
  const page = (n: number) => 1 + Math.floor(rand() * n);
  const first = page(15);
  const pages = await Promise.all([
    films(tmdb, { page: first, from: 2000 }),
    films(tmdb, { page: 1 + ((first + page(13)) % 15), from: 2000 }),
    films(tmdb, { page: page(2), from: 200, origin: ORIGINS[Math.floor(rand() * ORIGINS.length)] }),
  ]);
  const pool = [...new Map(pages.flat().filter((f) => !used.has(f.id)).map((f) => [f.id, f])).values()];
  const left = () => pool.filter((f) => !taken.has(f.id));
  const taken = new Set<number>();
  const take = <T extends { id: number }>(xs: T[]) => (xs.forEach((x) => taken.add(x.id)), xs);
  const mix = <T>(right: T, wrong: T[]) => {
    const options = shuffled([right, ...wrong], rand);
    return { options, right: options.indexOf(right) };
  };

  // Кадр: не самый известный и без надписей. Своя страна дня первым вопросом
  const stills: Question[] = [];
  for (const f of [...shuffled(pages[2]!.filter((x) => pool.includes(x)), rand).slice(0, 4), ...shuffled(pool, rand)]) {
    if (stills.length === 2) break;
    if (taken.has(f.id)) continue;
    const shots = (await tmdb.stills(f.id)).filter((s) => s !== f.still).slice(0, 6);
    const wrong = rivals(f, left(), 3, rand);
    if (!shots.length || wrong.length < 3) continue;
    take([f, ...wrong]);
    const { options, right } = mix(f, wrong);
    stills.push({ kind: 'still', image: shots[Math.floor(rand() * shots.length)]!, options: options.map(filmOf), right });
  }

  // Режиссёр: варианты берём у похожих фильмов
  let director: Question | null = null;
  for (const f of shuffled(left(), rand).slice(0, 5)) {
    const near = rivals(f, left(), 6, rand);
    const names = await Promise.all([f, ...near].map(async (x) => {
      const [ru, en] = await Promise.all([tmdb.movie(x.id, 'ru-RU'), tmdb.movie(x.id, 'en-US')]);
      return { ru: directorsOf(ru), en: directorsOf(en) };
    }));
    const [his, ...others] = names;
    if (his!.ru.length !== 1 || his!.en.length !== 1) continue; // двое режиссёров: ответов было бы два
    const wrong = new Map(others.filter((o) => o.ru.length === 1 && o.en.length === 1 && o.en[0] !== his!.en[0]).map((o) => [o.en[0]!, { ru: o.ru[0]!, en: o.en[0]! }]));
    if (wrong.size < 3) continue;
    take([f]);
    director = { kind: 'director', film: filmOf(f), ...mix({ ru: his!.ru[0]!, en: his!.en[0]! }, [...wrong.values()].slice(0, 3)) };
    break;
  }

  const pairs: Question[] = [];
  for (let i = 0; i < 2; i++) {
    const pair = rivalPair(left(), rand);
    if (!pair) break;
    take(pair);
    pairs.push({ kind: 'higher', options: pair.map((f) => ({ ...filmOf(f), rating: f.rating })), right: pair[0].rating > pair[1].rating ? 0 : 1 });
  }
  if (stills.length < 2 || !director || pairs.length < 2) throw new Error('Квиз не собрался: не хватило фильмов');
  return [stills[0]!, pairs[0]!, director, pairs[1]!, stills[1]!];
}

export const filmsIn = (qs: Question[]): number[] => qs.flatMap((q) => [...(q.kind === 'director' ? [q.film.id] : q.options.map((o) => o.id))]);

let failed = 0; // TMDB не ответил: пять минут не спрашиваем снова

// Квиз сегодняшнего дня. Собирает его первый, кто открыл приложение
export async function quizOf(db: Db, tmdb: TmdbClient, day: string): Promise<Question[] | null> {
  const find = async () => (await db.query.quizzes.findFirst({ where: sql`${quizzes.day} = ${day}` }))?.questions ?? null;
  const ready = await find();
  if (ready) return ready;
  if (Date.now() - failed < 300_000) return null;
  try {
    const past = await db.select({ q: quizzes.questions }).from(quizzes).where(sql`${quizzes.day} > ${day}::date - ${AGAIN}::int`);
    const used = new Set(past.flatMap((p) => filmsIn(p.q)));
    // страницы TMDB выпадают случайно: если на этих фильмов не хватило, пробуем другие
    const questions = await makeQuiz(tmdb, used).catch(() => makeQuiz(tmdb, used));
    await db.insert(quizzes).values({ day, questions }).onConflictDoNothing(); // собирали двое: у всех останется первый
    return await find();
  } catch (e) {
    failed = Date.now();
    throw e;
  }
}
