import PgBoss from 'pg-boss';

// Очередь фоновых задач прямо в PostgreSQL (pg-boss): без Redis,
// переживает перезапуск, повторяет задачу при ошибке.

export const JOBS = [
  'import.run',
  'import.apply-row',
  'catalog.refresh',
  'catalog.translate',
  'releases.check',
  'events.schedule-reminders',
  'events.remind',
  'events.after',
  'events.review',
  'events.moved',
  'events.spare-ticket',
  'events.big-screen',
  'sources.poll',
  'match.rebuild',
  'series.autopause',
  'recap.month',
  'notify.send',
  'moderation.dating-profile',
  'moderation.report',
  'dating.mutual',
  'account.export',
  'account.purge',
] as const;
export type JobName = (typeof JOBS)[number];

export interface Jobs {
  send(name: JobName, data: object, opts?: { startAfter?: number | Date; singletonKey?: string }): Promise<void>;
  work(name: JobName, handler: (data: Record<string, unknown>) => Promise<void>): Promise<void>;
  schedule(name: JobName, cron: string): Promise<void>;
  stop(): Promise<void>;
}

export async function createJobs(databaseUrl: string): Promise<Jobs> {
  const boss = new PgBoss({ connectionString: databaseUrl, schema: 'jobs' });
  boss.on('error', (e) => console.error('[jobs]', e));
  await boss.start();
  for (const name of JOBS) await boss.createQueue(name, { retryLimit: 3, retryDelay: 60, retryBackoff: true });

  return {
    async send(name, data, opts) {
      await boss.send(name, data, opts ?? {});
    },
    async work(name, handler) {
      await boss.work<Record<string, unknown>>(name, async (jobs) => {
        for (const job of jobs) await handler(job.data);
      });
    },
    async schedule(name, cron) {
      await boss.schedule(name, cron, {}, { tz: 'Asia/Tashkent' });
    },
    async stop() {
      await boss.stop();
    },
  };
}
