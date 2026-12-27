import { Bot, GrammyError, InlineKeyboard, InputFile, type Context, type Middleware } from 'grammy';
import { eq } from 'drizzle-orm';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { auditLog, datingProfiles, reports, users } from '../db/schema.ts';
import { cleanMessage, faultsText } from '../services/faults.ts';
import { langOf, type Lang } from '../services/titles.ts';
import { BOT_TEXTS as T } from './texts.ts';
import { getStats, statsText } from '../services/stats.ts';

// По умолчанию grammy ждёт ответа 500 секунд, функция на Vercel живёт 300
const CLIENT = { client: { timeoutSeconds: 20 } };

// Человек написал боту и тут же заблокировал его: ответить некому, это не сбой. Отдать
// Telegram ошибку нельзя: он будет присылать то же сообщение каждую минуту.
const blocked = (e: unknown) => e instanceof GrammyError && e.error_code === 403;
const forgiveBlocked: Middleware = (_ctx, next) =>
  next().catch((e) => {
    if (blocked(e)) return;
    // Telegram не принял сам ответ (400): повтор кончится тем же и задержит чужие сообщения
    if (!(e instanceof GrammyError && e.error_code === 400)) throw e;
    console.error('[bot]', cleanMessage(e));
  });

// Бот работает только в личной переписке. В группе кнопку приложения Telegram не разрешает,
// и ответ там всегда кончался бы ошибкой.
const onlyPrivate: Middleware = async (ctx, next) => {
  if (ctx.chat && (ctx.chat.type !== 'private' || ctx.chat.id !== ctx.from?.id)) return;
  await next();
};

// Основной бот: вход в Mini App, уведомления со ссылками startapp, приём файлов импорта.
export function createMainBot(config: Config, db: Db) {
  const bot = new Bot(config.BOT_TOKEN, CLIENT);
  bot.use(forgiveBlocked, onlyPrivate);
  const open = (lang: Lang, startParam?: string) =>
    new InlineKeyboard().webApp(T.open[lang], startParam ? `${config.MINI_APP_URL}?startapp=${startParam}` : config.MINI_APP_URL);
  // Язык из приложения, а кто в нём ещё не был, язык его Telegram. База не ответила: всё равно отвечаем.
  const langFor = async (from?: { id: number; language_code?: string }): Promise<Lang> => {
    const u = from && (await db.query.users.findFirst({ where: eq(users.tgId, from.id) }).catch(() => null));
    return langOf(u?.lang ?? from?.language_code);
  };
  const say = async (ctx: Context, what: 'start' | 'file' | 'any', startParam?: string) => {
    const lang = await langFor(ctx.from);
    await ctx.reply(T[what][lang], { reply_markup: open(lang, startParam) });
  };

  bot.command('start', (ctx) => say(ctx, 'start'));

  // Сколько человек пользуются: только автору. Пока его номер не задан, подсказываем номер тому, кто спросил.
  bot.command('stats', async (ctx, next) => {
    if (!config.ADMIN_TG_ID) return void (await ctx.reply(`Статистика откроется автору, когда его номер добавят в настройки. Твой номер в Telegram: ${ctx.from?.id}`));
    if (ctx.from?.id !== config.ADMIN_TG_ID) return next();
    await ctx.reply(statsText(await getStats(db)));
  });

  bot.command('faults', async (ctx, next) => {
    if (!config.ADMIN_TG_ID || ctx.from?.id !== config.ADMIN_TG_ID) return next();
    await ctx.reply(await faultsText(db));
  });

  // Файл экспорта можно прислать прямо в чат: подсказываем открыть импорт.
  bot.on('message:document', (ctx) => say(ctx, 'file', 'import'));

  bot.on('message:text', (ctx) => say(ctx, 'any'));

  return {
    bot,
    open,
    async notify(tgId: number, text: string, startParam?: string, lang: Lang = 'ru') {
      try {
        await bot.api.sendMessage(tgId, text, { reply_markup: open(lang, startParam) });
      } catch (e) {
        // приложение открыли по ссылке, а бота не запускали или выключили: писать некуда, это не сбой
        if (!blocked(e)) throw e;
      }
    },
    // Файлом, а не фотографией: Telegram сжал бы мелкие полоски листа. false — бот выключен
    async sendPicture(tgId: number, jpeg: Buffer, lang: Lang) {
      try {
        await bot.api.sendDocument(tgId, new InputFile(jpeg, 'kinokubrik.jpg'), { caption: T.picture[lang] });
        return true;
      } catch (e) {
        if (!blocked(e)) throw e;
        return false;
      }
    },
  };
}

// Админ-бот: модерация анкет и жалоб. Отвечает только владельцу (ADMIN_TG_ID).
export function createAdminBot(token: string, adminTgId: number, db: Db) {
  const bot = new Bot(token, CLIENT);
  bot.use(forgiveBlocked);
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
