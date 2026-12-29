import { webhookCallback, type Bot } from 'grammy';
import { buildApp } from './app.ts';
import { createAdminBot, createMainBot } from './bot/bots.ts';
import type { Config } from './config.ts';
import { createDb } from './db/client.ts';
import { aiCalls } from './db/schema.ts';
import { registerHandlers } from './jobs/handlers.ts';
import { createJobs } from './jobs/queue.ts';
import { createAi } from './services/ai.ts';
import { createBooks } from './services/books.ts';
import { createFaults } from './services/faults.ts';
import { createWiki } from './services/wikidata.ts';
import { createTmdb } from './services/tmdb.ts';

// Весь сервер из настроек: и для своего сервера (main.ts), и для Vercel (vercel.ts).
export async function createKinokubrik(config: Config) {
  const { db, pool } = createDb(config.DATABASE_URL);
  const tmdb = createTmdb(config.TMDB_TOKEN);
  const ai = createAi(config.ANTHROPIC_API_KEY, config.AI_MODEL, (u) => {
    // считаем расход ИИ без текста запросов
    void db.insert(aiCalls).values(u).catch(() => {});
  });
  const bot = createMainBot(config, db);
  const fault = createFaults(db, async (text) => {
    if (config.ADMIN_TG_ID) await bot.bot.api.sendMessage(config.ADMIN_TG_ID, text);
  });
  const jobs = createJobs(db, fault);
  const admin = config.ADMIN_BOT_TOKEN && config.ADMIN_TG_ID ? createAdminBot(config.ADMIN_BOT_TOKEN, config.ADMIN_TG_ID, db) : null;
  registerHandlers({ db, jobs, tmdb, bot, admin });

  const app = await buildApp({ config, db, ai, tmdb, books: createBooks(config.GOOGLE_BOOKS_KEY), wiki: createWiki(), jobs, fault, sendPicture: bot.sendPicture, bot: bot.voice });
  const hook = (path: string, b: Bot) => {
    const handle = webhookCallback(b, 'fastify', { secretToken: config.WEBHOOK_SECRET });
    app.post(path, async (req, reply) => {
      // Знакомство с Telegram grammy повторяет без конца. Не вышло за 10 секунд: отвечаем
      // ошибкой, её видно в /faults, а сообщение Telegram пришлёт ещё раз.
      if (!b.isInited()) await b.init(AbortSignal.timeout(10_000) as never);
      return handle(req, reply);
    });
  };
  hook('/tg/webhook', bot.bot);
  if (admin) hook('/tg/admin-webhook', admin.bot);
  return { app, jobs, pool };
}
