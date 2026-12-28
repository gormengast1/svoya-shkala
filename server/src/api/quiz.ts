import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import { quizPicks } from '../db/schema.ts';
import { QUIZ_CROWD, type Question } from '../domain/quiz.ts';
import { quizOf } from '../services/quiz.ts';
import type { Lang } from '../services/titles.ts';

// День по Ташкенту: у всех один квиз и меняется он у всех разом
export const quizDay = (now = Date.now()) => new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);

export async function quizRoutes(app: FastifyInstance, { db, tmdb, bot }: Deps) {
  const missing = () => new ApiError(503, 'quiz', 'Квиз пока не собрался. Загляни через несколько минут');

  // Правильный ответ и оценки уходят только после того, как человек ответил
  function shown(q: Question, pick: number | undefined, lang: Lang) {
    const name = (x: { ru: string; en: string }) => (lang === 'en' ? x.en : x.ru);
    const film = (f: { id: number; ru: string; en: string; year: number | null; poster: string | null }) => ({ tmdbId: f.id, title: name(f), year: f.year, poster: f.poster });
    const answered = pick !== undefined;
    const answer = answered ? { pick, right: q.right } : {};
    if (q.kind === 'still') return { kind: q.kind, image: q.image, options: q.options.map((o) => ({ text: name(o), year: o.year })), film: answered ? film(q.options[q.right]!) : null, ...answer };
    if (q.kind === 'director') return { kind: q.kind, film: film(q.film), options: q.options.map((o) => ({ text: name(o) })), ...answer };
    return { kind: q.kind, film: null, options: q.options.map((o) => ({ text: name(o), year: o.year, poster: o.poster, tmdbId: o.id, rating: answered ? o.rating : null })), ...answer };
  }

  async function state(userId: string, day: string, questions: Question[], lang: Lang) {
    const mine = await db.query.quizPicks.findFirst({ where: and(eq(quizPicks.userId, userId), eq(quizPicks.day, day)) });
    const picks = mine?.picks ?? [];
    const crowd = mine?.done
      ? (await db.execute<{ n: number; mean: number }>(sql`select count(*)::int as n, round(avg(score), 1)::float as mean from quiz_picks where day = ${day} and done`)).rows[0]!
      : null;
    return {
      day, total: questions.length, done: mine?.done ?? false, score: mine?.score ?? 0,
      mean: crowd && crowd.n >= QUIZ_CROWD ? crowd.mean : null,
      questions: questions.map((q, i) => shown(q, picks[i], lang)),
    };
  }

  app.get('/quiz', async (req) => {
    const userId = requireUser(req);
    const day = quizDay();
    const questions = await quizOf(db, tmdb, day).catch((e: unknown) => {
      req.log.warn(e, 'Квиз не собрался');
      return null;
    });
    if (!questions) throw missing();
    return state(userId, day, questions, req.lang);
  });

  // Ответ на вопрос n. Вопросы идут по порядку, передумать нельзя. Начатый до полуночи можно доиграть
  app.post('/quiz', async (req) => {
    const userId = requireUser(req);
    const b = z.object({ day: z.iso.date(), n: z.number().int().min(0).max(20), pick: z.number().int().min(0).max(9) }).parse(req.body);
    if (b.day !== quizDay() && b.day !== quizDay(Date.now() - 86_400_000)) throw new ApiError(409, 'old-quiz', 'Этот квиз уже закончился. Открой сегодняшний');
    const questions = b.day === quizDay() ? await quizOf(db, tmdb, b.day).catch(() => null) : (await db.query.quizzes.findFirst({ where: (t) => eq(t.day, b.day) }))?.questions;
    const q = questions?.[b.n];
    if (!questions) throw missing();
    if (!q || b.pick >= q.options.length) throw new ApiError(400, 'validation', 'Проверь поля');
    await db.insert(quizPicks).values({ userId, day: b.day }).onConflictDoNothing();
    // повтор того же запроса ничего не меняет: места в списке ответов уже заняты
    await db.execute(sql`update quiz_picks set picks = picks || ${b.pick}::smallint, score = score + ${b.pick === q.right ? 1 : 0}::int, done = ${b.n + 1 === questions.length}
      where user_id = ${userId} and day = ${b.day} and cardinality(picks) = ${b.n}`);
    return state(userId, b.day, questions, req.lang);
  });

  app.get('/quiz/link', async (req) => {
    requireUser(req);
    const link = await bot?.link('quiz');
    if (!link) throw new ApiError(503, 'bot', 'Ссылка не получилась. Попробуй ещё раз');
    return { link };
  });
}
