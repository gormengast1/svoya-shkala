import { Bot, InlineKeyboard } from 'grammy';
import { eq } from 'drizzle-orm';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { auditLog, datingProfiles, reports } from '../db/schema.ts';

// Основной бот: вход в Mini App, уведомления со ссылками startapp, приём файлов импорта.
export function createMainBot(config: Config) {
  const bot = new Bot(config.BOT_TOKEN);
  const open = (startParam?: string) =>
    new InlineKeyboard().webApp('Открыть', startParam ? `${config.MINI_APP_URL}?startapp=${startParam}` : config.MINI_APP_URL);

  bot.command('start', (ctx) =>
    ctx.reply('Кинокубрик: записывай фильмы, сериалы и книги — каждая оценка встанет на твою личную шкалу', { reply_markup: open() }),
  );

  // Файл экспорта можно прислать прямо в чат: подсказываем открыть импорт.
  bot.on('message:document', (ctx) =>
    ctx.reply('Чтобы перенести историю, открой «Импорт» в приложении и выбери этот файл', { reply_markup: open('import') }),
  );

  bot.on('message:text', (ctx) =>
    ctx.reply('Я присылаю новые серии, показы и итоги. Всё остальное — в приложении', { reply_markup: open() }),
  );

  return {
    bot,
    open,
    async notify(tgId: number, text: string, startParam?: string) {
      await bot.api.sendMessage(tgId, text, { reply_markup: open(startParam) });
    },
  };
}

// Админ-бот: модерация анкет и жалоб. Отвечает только владельцу (ADMIN_TG_ID).
export function createAdminBot(config: Config, db: Db) {
  const bot = new Bot(config.ADMIN_BOT_TOKEN);
  bot.use(async (ctx, next) => {
    if (ctx.from?.id !== config.ADMIN_TG_ID) return;
    await next();
  });

  const log = (action: string, details: object) => db.insert(auditLog).values({ actorTgId: config.ADMIN_TG_ID, action, details });

  bot.callbackQuery(/^dating:(approve|reject):(.+)$/, async (ctx) => {
    const [, action, userId] = ctx.match;
    await db.update(datingProfiles).set({ approved: action === 'approve', enabled: action === 'approve' }).where(eq(datingProfiles.userId, userId!));
    await log(`dating.${action}`, { userId });
    await ctx.editMessageReplyMarkup();
    await ctx.answerCallbackQuery(action === 'approve' ? 'Одобрено' : 'Отклонено');
  });

  bot.callbackQuery(/^report:(close|act):(.+)$/, async (ctx) => {
    const [, action, reportId] = ctx.match;
    await db.update(reports).set({ status: action === 'act' ? 'acted' : 'closed' }).where(eq(reports.id, reportId!));
    await log(`report.${action}`, { reportId });
    await ctx.editMessageReplyMarkup();
    await ctx.answerCallbackQuery('Готово');
  });

  return {
    bot,
    async askDating(userId: string, summary: string) {
      await bot.api.sendMessage(config.ADMIN_TG_ID, `Новая анкета\n${summary}`, {
        reply_markup: new InlineKeyboard().text('Одобрить', `dating:approve:${userId}`).text('Отклонить', `dating:reject:${userId}`),
      });
    },
    async askReport(reportId: string, summary: string) {
      await bot.api.sendMessage(config.ADMIN_TG_ID, `Жалоба\n${summary}`, {
        reply_markup: new InlineKeyboard().text('Принять меры', `report:act:${reportId}`).text('Закрыть', `report:close:${reportId}`),
      });
    },
  };
}

export type MainBot = ReturnType<typeof createMainBot>;
export type AdminBot = ReturnType<typeof createAdminBot>;
