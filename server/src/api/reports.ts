import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../app.ts';
import { requireUser } from '../app.ts';
import { reports } from '../db/schema.ts';

export async function reportRoutes(app: FastifyInstance, { db, jobs }: Deps) {
  // Жалоба сразу уходит в очередь админ-бота.
  app.post('/reports', async (req, reply) => {
    const reporterId = requireUser(req);
    const b = z
      .object({
        targetType: z.enum(['user', 'review', 'event', 'message', 'dating']),
        targetId: z.string().min(1).max(64),
        reason: z.string().min(1).max(500),
      })
      .parse(req.body);
    const [r] = await db.insert(reports).values({ reporterId, ...b }).returning();
    await jobs.send('moderation.report', { reportId: r!.id });
    return reply.status(201).send({ ok: true, message: 'Спасибо, жалобу посмотрим. Заблокировать человека можно сразу в его профиле' });
  });
}
