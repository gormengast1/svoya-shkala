import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import type { Deps } from '../app.ts';
import { ApiError } from '../app.ts';
import { readerFor } from '../config.ts';
import { InitDataError, validateInitData } from '../auth/initData.ts';
import { issueSession } from '../auth/session.ts';
import { users } from '../db/schema.ts';
import { cleanMessage } from '../services/faults.ts';
import { markDay } from '../services/stats.ts';

const LANGS = new Set(['ru', 'uz', 'en']);

export async function authRoutes(app: FastifyInstance, { config, db, jobs }: Deps) {
  // Свой номер человек видит здесь же, чтобы передать его автору и попасть в список.
  function checkAccess(tgId: number) {
    if (config.ACCESS === 'all' || config.ACCESS.split(',').some((x) => Number(x) === tgId)) return;
    throw new ApiError(403, 'closed', `Кинокубрик пока закрыт. Чтобы войти, передай автору свой номер в Telegram: ${tgId}`);
  }

  // Mini App шлёт window.Telegram.WebApp.initData, получает токен сессии.
  app.post('/auth/telegram', async (req) => {
    const { initData } = z.object({ initData: z.string().min(1) }).parse(req.body);
    let data;
    try {
      data = validateInitData(initData, config.BOT_TOKEN);
    } catch (e) {
      if (e instanceof InitDataError) throw new ApiError(401, `init-data-${e.code}`, 'Открой приложение заново из Telegram');
      throw e;
    }
    const tg = data.user;
    checkAccess(tg.id);
    const lang = LANGS.has(tg.language_code ?? '') ? (tg.language_code === 'uz' ? 'uz-latn' : tg.language_code!) : 'ru';
    const name = [tg.first_name, tg.last_name].filter(Boolean).join(' ');

    // Имя, фото и язык берём из Telegram только при первом входе: потом человек меняет их сам.
    const [user] = await db
      .insert(users)
      .values({ tgId: tg.id, name, photoUrl: tg.photo_url ?? null, lang })
      .onConflictDoUpdate({ target: users.tgId, set: { deletedAt: sql`null` } })
      .returning();
    if (!user) throw new ApiError(500, 'user', 'Не получилось войти, попробуй ещё раз');
    await markDay(db, user.id).catch((e) => req.log.error(e)); // статистика не должна мешать войти
    // названия, которые не догрузились в прошлый раз; если всё есть, задача кончится одним запросом
    if (user.lang !== 'ru') await jobs.send('catalog.translate', { userId: user.id }, { singletonKey: user.id }).catch((e) => req.log.error(cleanMessage(e)));

    return {
      token: issueSession(user.id, config.SESSION_SECRET),
      user: { id: user.id, name: user.name, lang: user.lang, reader: readerFor(config, tg.id) },
      startParam: data.startParam, // куда вести: фильм, показ, итоги
    };
  });
}
