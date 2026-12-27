import { webhookCallback } from 'grammy';
import { buildApp } from './app.ts';
import { createAdminBot, createMainBot } from './bot/bots.ts';
import type { Config } from './config.ts';
import { createDb } from './db/client.ts';
import { aiCalls } from './db/schema.ts';
import { registerHandlers } from './jobs/handlers.ts';
import { createJobs } from './jobs/queue.ts';
import { createAi } from './services/ai.ts';
import { createTmdb } from './services/tmdb.ts';

// Весь сервер из настроек: и для своего сервера (main.ts), и для Vercel (vercel.ts).
export async function createKinokubrik(config: Config) {
  const { db, pool } = createDb(config.DATABASE_URL);
  const jobs = createJobs(db);
  const tmdb = createTmdb(config.TMDB_TOKEN);
  const ai = createAi(config.ANTHROPIC_API_KEY, config.AI_MODEL, (u) => {
    // считаем расход ИИ без текста запросов
    void db.insert(aiCalls).values(u).catch(() => {});
  });
  const bot = createMainBot(config, db);
  const admin = config.ADMIN_BOT_TOKEN && config.ADMIN_TG_ID ? createAdminBot(config.ADMIN_BOT_TOKEN, config.ADMIN_TG_ID, db) : null;
  registerHandlers({ db, jobs, tmdb, bot, admin });

  const app = await buildApp({ config, db, ai, tmdb, jobs });
  const secret = { secretToken: config.WEBHOOK_SECRET };
  app.post('/tg/webhook', webhookCallback(bot.bot, 'fastify', secret));
  if (admin) app.post('/tg/admin-webhook', webhookCallback(admin.bot, 'fastify', secret));
  return { app, jobs, pool };
}
