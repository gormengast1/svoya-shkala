import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser, type Deps } from '../app.ts';

// Сбои в самом приложении. Текст чистится ещё раз на сервере (services/faults.ts).
const body = z.object({
  crash: z.boolean().default(false),
  screen: z.string().regex(/^[a-z-]{1,30}$/),
  message: z.string().max(1000),
  stack: z.string().max(4000).nullish(),
  version: z.string().regex(/^[\w-]{1,12}$/),
});

export async function faultRoutes(app: FastifyInstance, { fault }: Deps) {
  app.post('/faults', async (req) => {
    const userId = requireUser(req);
    const b = body.parse(req.body);
    await fault?.({ side: b.crash ? 'crash' : 'client', where: b.screen, error: b.message, stack: b.stack, version: b.version, userId });
    return { ok: true };
  });
}
