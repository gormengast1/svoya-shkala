import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError, requireUser } from '../app.ts';
import type { Db } from '../db/client.ts';
import { storyPictures, users } from '../db/schema.ts';

const BYTES = 3 * 1024 * 1024; // запрос больше 4,5 МБ Vercel не примет
const KIND = z.object({ kind: z.enum(['year', 'block', 'review', 'quiz']).default('year') });

export async function dropOldStories(db: Db) {
  await db.execute(sql`delete from story_pictures where created_at < now() - interval '1 day'`);
}

// Картинку рисует телефон. В чат её присылает бот, в историю Telegram забирает сам по адресу.
export async function storyRoutes(app: FastifyInstance, { db, bot, sendPicture }: Deps) {
  async function jpegOf(req: { file(): Promise<{ toBuffer(): Promise<Buffer> } | undefined> }) {
    const data = await (await req.file())?.toBuffer();
    if (!data?.length || data.length > BYTES || !(data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)) {
      throw new ApiError(400, 'picture', 'Картинка не получилась. Попробуй ещё раз');
    }
    return data;
  }

  // /me/year/picture — старый адрес: приложение, открытое до выкладки, шлёт туда
  for (const path of ['/me/picture', '/me/year/picture']) {
    app.post(path, async (req) => {
      const userId = requireUser(req);
      const { kind } = KIND.parse(req.query);
      const data = await jpegOf(req);
      const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
      if (!u || !sendPicture || !(await sendPicture(u.tgId, data, req.lang, kind))) {
        throw new ApiError(409, 'bot', 'Бот не может тебе написать. Открой чат с ботом, нажми «Запустить» и попробуй ещё раз');
      }
      return { ok: true };
    });
  }

  // Новая картинка заменяет прошлую вместе с адресом. link — куда звать из истории
  app.post('/me/story', async (req) => {
    const userId = requireUser(req);
    const { kind } = KIND.parse(req.query);
    const set = { id: crypto.randomUUID(), data: await jpegOf(req), createdAt: new Date() };
    await db.insert(storyPictures).values({ userId, ...set }).onConflictDoUpdate({ target: storyPictures.userId, set });
    const link = await bot?.link(kind === 'quiz' ? 'quiz' : 'story').catch(() => null);
    return { path: `/v1/stories/${set.id}.jpg`, link: link ?? null };
  });

  // Telegram приходит без входа: пускает случайный номер, и живёт он сутки
  app.get('/stories/:id', async (req, reply) => {
    const id = z.string().uuid().safeParse((req.params as { id: string }).id.replace(/\.jpg$/, ''));
    const p = id.success ? await db.query.storyPictures.findFirst({ where: eq(storyPictures.id, id.data) }) : null;
    if (!p || Date.now() - p.createdAt.getTime() > 86_400_000) throw new ApiError(404, 'picture', 'Картинки уже нет');
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff').send(p.data);
  });
}
