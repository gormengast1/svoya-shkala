import { Bot, GrammyError, InlineKeyboard } from 'grammy';
import { eq } from 'drizzle-orm';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { auditLog, datingProfiles, reports } from '../db/schema.ts';
import { faultsText } from '../services/faults.ts';
import { getStats, statsText } from '../services/stats.ts';

// По умолчанию grammy ждёт ответа 500 секунд, функция на Vercel живёт 300
const CLIENT = { client: { timeoutSeconds: 20 } };

// Основной бот: вход в Mini App, уведомления со ссылками startapp, приём файлов импорта.
export function createMainBot(config: Config, db: Db) {
  const bot = new Bot(config.BOT_TOKEN, CLIENT);
  const open = (startParam?: string) =>
    new InlineKeyboard().webApp('Открыть', startParam ? `${config.MINI_APP_URL}?startapp=${startParam}` : config.MINI_APP_URL);

  bot.command('start', (ctx) =>
    ctx.reply('Кинокубрик: твой дневник фильмов. Записывай, что посмотрел, ставь оценки, собирай «Хочу посмотреть». Историю из Letterboxd можно перенести целиком', { reply_markup: open() }),
  );

  // Сколько человек пользуются: только автору. Пока его номер не задан, подсказываем номер тому, кто спросил.
  bot.command('stats', async (ctx, next) => {
    if (!config.ADMIN_TG_ID) return void (await ctx.reply(`Статистика откроется автору, когда его номер добавят в настройки. Твой номер в Telegram: ${ctx.from?.id}`));
    if (ctx.from?.id !== config.ADMIN_TG_ID || ctx.chat.type !== 'private') return next();
    await ctx.reply(statsText(await getStats(db)));
  });

  bot.command('faults', async (ctx, next) => {
    if (!config.ADMIN_TG_ID || ctx.from?.id !== config.ADMIN_TG_ID || ctx.chat.type !== 'private') return next();
    await ctx.reply(await faultsText(db));
  });

  // Файл экспорта можно прислать прямо в чат: подсказываем открыть импорт.
  bot.on('message:document', (ctx) =>
    ctx.reply('Чтобы перенести историю, открой «Перенос из Letterboxd» в приложении и выбери этот файл', { reply_markup: open('import') }),
  );

  bot.on('message:text', (ctx) =>
    ctx.reply('Всё в приложении, открывай', { reply_markup: open() }),
  );

  return {
    bot,
    open,
    async notify(tgId: number, text: string, startParam?: string) {
      try {
        await bot.api.sendMessage(tgId, text, { reply_markup: open(startParam) });
      } catch (e) {
        // приложение открыли по ссылке, а бота не запускали или выключили: писать некуда, это не сбой
        if (!(e instanceof GrammyError && e.error_code === 403)) throw e;
      }
    },
  };
}

// Админ-бот: модерация анкет и жалоб. Отвечает только владельцу (ADMIN_TG_ID).
export function createAdminBot(token: string, adminTgId: number, db: Db) {
  const bot = new Bot(token, CLIENT);
  bot.use(async (ctx, next) => {
    if (ctx.from?.id !== adminTgId) return;
    await next();
  });

  const log = (action: string, details: object) => db.insert(auditLog).values({ actorTgId: adminTgId, action, details });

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
      await bot.api.sendMessage(adminTgId, `Новая анкета\n${summary}`, {
        reply_markup: new InlineKeyboard().text('Одобрить', `dating:approve:${userId}`).text('Отклонить', `dating:reject:${userId}`),
      });
    },
    async askReport(reportId: string, summary: string) {
      await bot.api.sendMessage(adminTgId, `Жалоба\n${summary}`, {
        reply_markup: new InlineKeyboard().text('Принять меры', `report:act:${reportId}`).text('Закрыть', `report:close:${reportId}`),
      });
    },
  };
}

export type MainBot = ReturnType<typeof createMainBot>;
export type AdminBot = ReturnType<typeof createAdminBot>;
