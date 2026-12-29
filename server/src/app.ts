import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { ZodError } from 'zod';
import type { Config } from './config.ts';
import type { Db } from './db/client.ts';
import type { Ai } from './services/ai.ts';
import type { TmdbClient } from './services/tmdb.ts';
import type { BooksClient } from './services/books.ts';
import type { Jobs } from './jobs/queue.ts';
import { readSession } from './auth/session.ts';
import { authRoutes } from './api/auth.ts';
import { meRoutes } from './api/me.ts';
import { entryRoutes } from './api/entries.ts';
import { workRoutes } from './api/works.ts';
import { importRoutes } from './api/imports.ts';
import { eventRoutes } from './api/events.ts';
import { datingRoutes } from './api/dating.ts';
import { seriesRoutes } from './api/series.ts';
import { wantRoutes } from './api/want.ts';
import { profileRoutes } from './api/profile.ts';
import { recapRoutes } from './api/recap.ts';
import { storyRoutes } from './api/story.ts';
import { bookRoutes } from './api/books.ts';
import type { Wiki } from './services/wikidata.ts';
import type { BotVoice } from './bot/bots.ts';
import { peopleRoutes } from './api/people.ts';
import { quizRoutes } from './api/quiz.ts';
import { bookNoteRoutes } from './api/bookNotes.ts';
import { listRoutes } from './api/lists.ts';
import { trashRoutes } from './api/trash.ts';
import { spliceRoutes } from './api/splices.ts';
import { clubRoutes } from './api/clubs.ts';
import { pairRoutes } from './api/pairs.ts';
import { nowRoutes } from './api/now.ts';
import { faultRoutes } from './api/faults.ts';
import { cleanMessage, cleanStack, type ReportFault } from './services/faults.ts';
import { langOf, type Lang } from './services/titles.ts';
import { limitRequests } from './limits.ts';

export interface Deps {
  config: Config;
  db: Db;
  ai: Ai;
  tmdb: TmdbClient;
  books: BooksClient;
  wiki?: Wiki; // без неё связи книг и фильмов просто нет
  jobs: Jobs;
  sendPicture?: (tgId: number, jpeg: Buffer, lang: Lang, kind: 'year' | 'block' | 'review' | 'quiz') => Promise<boolean>; // false — бот у человека выключен
  bot?: BotVoice;
  fault?: ReportFault;
}

declare module 'fastify' {
  interface FastifyRequest {
    userId: string | null;
    lang: Lang; // на каком языке названия и описания
  }
}

// Ошибка с понятным текстом для клиента: что случилось и что делать.
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requireUser(req: FastifyRequest): string {
  if (!req.userId) throw new ApiError(401, 'auth', 'Войди заново: открой приложение из Telegram');
  return req.userId;
}

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: deps.config.NODE_ENV === 'production' ? 'info' : 'debug' }, bodyLimit: 1_000_000 });
  await app.register(cors, { origin: [new URL(deps.config.MINI_APP_URL).origin] });
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

  app.decorateRequest('userId', null);
  app.decorateRequest('lang', 'ru');
  app.addHook('onRequest', async (req) => {
    req.lang = langOf(req.headers['x-lang']);
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) {
      req.userId = readSession(h.slice(7), deps.config.SESSION_SECRET)?.uid ?? null;
    }
  });

  limitRequests(app);

  app.setErrorHandler(async (err, req, reply) => {
    if (err instanceof ApiError) return reply.status(err.status).send({ error: err.code, message: err.message });
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: 'validation', message: 'Проверь поля', issues: err.issues });
    }
    // нулевой символ в тексте PostgreSQL не хранит: виноват запрос. Остальные отказы базы — наши сбои
    if (((err as Error).cause as { code?: unknown } | undefined)?.code === '22021') return reply.status(400).send({ error: 'validation', message: 'Проверь поля' });
    // запрос с ошибкой, которую Fastify понял сам: слишком большой, не JSON
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status < 500) return reply.status(status).send({ error: 'request', message: 'Не получилось прочитать запрос' });
    // в журнал тоже без значений из запроса: там бывают рецензии
    const where = `${req.method} ${req.routeOptions.url ?? 'неизвестный адрес'}`;
    req.log.error({ where, message: cleanMessage(err), stack: cleanStack((err as Error).stack) });
    await deps.fault?.({ side: 'server', where, error: err, userId: req.userId });
    return reply.status(500).send({ error: 'internal', message: 'Что-то пошло не так на сервере. Попробуй ещё раз' });
  });

  app.get('/health', async () => ({ ok: true }));

  await app.register(
    async (v1) => {
      await authRoutes(v1, deps);
      await meRoutes(v1, deps);
      await entryRoutes(v1, deps);
      await workRoutes(v1, deps);
      await importRoutes(v1, deps);
      await eventRoutes(v1, deps);
      await clubRoutes(v1, deps);
      await spliceRoutes(v1, deps);
      // Анкеты и жалобы на них разбирает автор в боте. Некому разбирать — знакомств нет
      if (deps.config.PEOPLE === 'on' && deps.config.ADMIN_TG_ID) {
        await datingRoutes(v1, deps);
      }
      await seriesRoutes(v1, deps);
      await wantRoutes(v1, deps);
      await pairRoutes(v1, deps);
      await peopleRoutes(v1, deps);
      await listRoutes(v1, deps);
      await trashRoutes(v1, deps);
      await quizRoutes(v1, deps);
      await bookNoteRoutes(v1, deps);
      await profileRoutes(v1, deps);
      await recapRoutes(v1, deps);
      await storyRoutes(v1, deps);
      await bookRoutes(v1, deps);
      await nowRoutes(v1, deps);
      await faultRoutes(v1, deps);
    },
    { prefix: '/v1' },
  );

  return app;
}
