import { webhookCallback } from 'grammy';
import { loadConfig } from './config.ts';
import { createDb } from './db/client.ts';
import { aiCalls } from './db/schema.ts';
import { createJobs } from './jobs/queue.ts';
import { registerHandlers } from './jobs/handlers.ts';
import { createTmdb } from './services/tmdb.ts';
import { createAi } from './services/ai.ts';
import { createAdminBot, createMainBot } from './bot/bots.ts';
import { buildApp } from './app.ts';
import { eq } from 'drizzle-orm';
import { users } from './db/schema.ts';
import { botSummary, importPost } from './services/eventImport.ts';

// Один процесс: API, оба бота (вебхуки) и фоновые задачи.
const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const jobs = await createJobs(config.DATABASE_URL);
const tmdb = createTmdb(config.TMDB_TOKEN);
const ai = createAi(config.ANTHROPIC_API_KEY, config.AI_MODEL, (u) => {
  // считаем расход ИИ без текста запросов
  void db.insert(aiCalls).values(u).catch(() => {});
});
const main = createMainBot(config, async (tgId, text) => {
  const u = await db.query.users.findFirst({ where: eq(users.tgId, tgId) });
  if (!u) return { text: 'Сначала открой приложение один раз — потом пересылай анонсы', draftId: null };
  const r = await importPost(db, ai, u.id, text);
  return { text: botSummary(r) + '\nПроверь и опубликуй:', draftId: r.sessions.length ? r.draftId : null };
});
const admin = createAdminBot(config, db, (channel) => jobs.send('sources.poll', channel ? { channel } : {}));
await Promise.all([main.bot.init(), admin.bot.init()]);

await registerHandlers({ db, jobs, tmdb, bot: main, admin, ai });

const app = await buildApp({ config, db, ai, tmdb, jobs });
app.post('/tg/webhook', webhookCallback(main.bot, 'fastify', { secretToken: config.WEBHOOK_SECRET }));
app.post('/tg/admin-webhook', webhookCallback(admin.bot, 'fastify', { secretToken: config.WEBHOOK_SECRET }));

if (config.NODE_ENV === 'production') {
  await main.bot.api.setWebhook(`${config.PUBLIC_URL}/tg/webhook`, { secret_token: config.WEBHOOK_SECRET });
  await admin.bot.api.setWebhook(`${config.PUBLIC_URL}/tg/admin-webhook`, { secret_token: config.WEBHOOK_SECRET });
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    app.log.info(`${signal}: останавливаемся`);
    await app.close();
    await jobs.stop();
    await pool.end();
    process.exit(0);
  });
}
