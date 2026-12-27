import { setupBots } from './bot/setup.ts';
import { loadConfig } from './config.ts';
import { createKinokubrik } from './create.ts';

// Свой сервер: один процесс, внутри API, боты (вебхуки) и фоновые задачи.
const config = loadConfig();
const { app, jobs, pool } = await createKinokubrik(config);
if (config.NODE_ENV === 'production') await setupBots(config);
await app.listen({ port: config.PORT, host: '0.0.0.0' });
jobs.start();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    app.log.info(`${signal}: останавливаемся`);
    await app.close();
    await jobs.stop();
    await pool.end();
    process.exit(0);
  });
}
