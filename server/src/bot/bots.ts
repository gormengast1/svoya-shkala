import { Bot, GrammyError, InlineKeyboard, InputFile, type Context, type Middleware } from 'grammy';
import { eq } from 'drizzle-orm';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { auditLog, datingProfiles, reports, users } from '../db/schema.ts';
import { cleanMessage, faultsText } from '../services/faults.ts';
import { langOf, type Lang } from '../services/titles.ts';
import { BOT_TEXTS as T } from './texts.ts';
import { PAIR_CODE } from '../domain/pairs.ts';
import { decideReport } from '../services/moderation.ts';
import { HANDLE } from '../domain/people.ts';
import { getReturns, getStats, returnsText, statsText } from '../services/stats.ts';

// Что сервер говорит людям через бота
export interface BotVoice {
  link(payload: string): Promise<string>; // t.me/бот?start=…
  pairJoined(tgId: number, name: string, code: string, lang: Lang): Promise<void>;
  social(tgId: number, lang: Lang, kind: 'follow' | 'comment', name: string): Promise<void>;
  report(id: string, r: { type: 'user' | 'review' | 'comment' | 'list'; reason: string; handle: string | null; text: string; times: number; hidden: boolean }): Promise<void>;
}
const REASONS: Record<string, string> = { spam: 'спам', rude: 'грубость', spoiler: 'спойлер без метки', other: 'другое' };
const WHAT = { user: 'Профиль', review: 'Рецензия', comment: 'Ответ', list: 'Список' };

// Имя человек пишет сам, а сообщение приходит от бота: «evil.com» или «@кто-то» стали бы ссылкой
export const plainName = (s: string) => s.replace(/[^\p{L}\p{M}\p{N} '’ʻʼ-]+/gu, ' ').replace(/\s+/g, ' ').trim() || '…';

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
  const say = async (ctx: Context, what: 'start' | 'file' | 'any' | 'pair' | 'person' | 'list' | 'quiz', startParam?: string) => {
    const lang = await langFor(ctx.from);
    await ctx.reply(T[what][lang], { reply_markup: open(lang, startParam) });
  };

  // Ссылки друзей: ?start=pair_… на выбор вдвоём, ?start=u_… на профиль, ?start=l_… на список, ?start=quiz на киноквиз
  bot.command('start', (ctx) => {
    const p = String(ctx.match ?? '');
    return p.startsWith('pair_') && PAIR_CODE.test(p.slice(5)) ? say(ctx, 'pair', p)
      : p.startsWith('u_') && HANDLE.test(p.slice(2)) ? say(ctx, 'person', p)
      : /^l_[\da-f-]{36}$/.test(p) ? say(ctx, 'list', p)
      : p === 'quiz' ? say(ctx, 'quiz', p) : say(ctx, 'start');
  });

  // Сколько человек пользуются: только автору. Пока его номер не задан, подсказываем номер тому, кто спросил.
  bot.command('stats', async (ctx, next) => {
    if (!config.ADMIN_TG_ID) return void (await ctx.reply(`Статистика откроется автору, когда его номер добавят в настройки. Твой номер в Telegram: ${ctx.from?.id}`));
    if (ctx.from?.id !== config.ADMIN_TG_ID) return next();
    await ctx.reply(statsText(await getStats(db)));
  });

  // Где люди уходят: возвращаются ли через неделю, две и четыре
  bot.command('returns', async (ctx, next) => {
    if (!config.ADMIN_TG_ID || ctx.from?.id !== config.ADMIN_TG_ID) return next();
    await ctx.reply(returnsText(await getReturns(db)));
  });

  bot.command('faults', async (ctx, next) => {
    if (!config.ADMIN_TG_ID || ctx.from?.id !== config.ADMIN_TG_ID) return next();
    await ctx.reply(await faultsText(db));
  });

  // Решение по жалобе. Нажать может только автор: кнопки приходят ему, но номер проверяем всё равно
  bot.callbackQuery(/^mod:(remove|keep|mute):([\da-f-]{36})$/, async (ctx) => {
    if (!config.ADMIN_TG_ID || ctx.from.id !== config.ADMIN_TG_ID) return void (await ctx.answerCallbackQuery());
    const said = await decideReport(db, ctx.match[2]!, ctx.match[1] as 'remove' | 'keep' | 'mute', ctx.from.id);
    await ctx.answerCallbackQuery(said);
    if (ctx.callbackQuery.message) await ctx.reply(said, { reply_parameters: { message_id: ctx.callbackQuery.message.message_id, allow_sending_without_reply: true } });
  });

  bot.callbackQuery('stop:works', async (ctx) => {
    const u = await db.query.users.findFirst({ where: eq(users.tgId, ctx.from.id) });
    if (u) await db.update(users).set({ notificationGroups: { social: true, events: true, people: true, ...u.notificationGroups, works: false } }).where(eq(users.id, u.id));
    const lang = langOf(u?.lang ?? ctx.from.language_code);
    await ctx.answerCallbackQuery({ text: T.stopped[lang], show_alert: true });
    await ctx.editMessageReplyMarkup({ reply_markup: open(lang) }).catch(() => {}); // кнопка уже ни к чему, а не убралась — не беда
  });

  // Файл экспорта можно прислать прямо в чат: подсказываем открыть импорт.
  bot.on('message:document', (ctx) => say(ctx, 'file', 'import'));

  bot.on('message:text', (ctx) => say(ctx, 'any'));

  async function notify(tgId: number, text: string, startParam?: string, lang: Lang = 'ru') {
    try {
      await bot.api.sendMessage(tgId, text, { reply_markup: open(lang, startParam) });
    } catch (e) {
      // приложение открыли по ссылке, а бота не запускали или выключили: писать некуда, это не сбой
      if (!blocked(e)) throw e;
    }
  }
  // Бот пишет сам: рядом всегда кнопка, чтобы это прекратить
  async function remind(tgId: number, text: string, startParam: string, lang: Lang) {
    try {
      await bot.api.sendMessage(tgId, text, { reply_markup: open(lang, startParam).row().text(T.stop[lang], 'stop:works'), link_preview_options: { is_disabled: true } });
    } catch (e) {
      // бота выключили или ни разу не запускали: писать некуда
      if (!blocked(e) && !(e instanceof GrammyError && /chat not found/i.test(e.description))) throw e;
    }
  }
  let username: string | undefined;

  return {
    bot,
    open,
    voice: {
      link: async (payload) => `https://t.me/${(username ??= (await bot.api.getMe()).username)}?start=${payload}`,
      pairJoined: (tgId, name, code, lang) => notify(tgId, T.pairJoined[lang](plainName(name)), `pair_${code}`, lang),
      social: (tgId, lang, kind, name) => notify(tgId, T[kind][lang](plainName(name)), 'notices', lang),
      async report(id, r) {
        if (!config.ADMIN_TG_ID) return;
        const head = `Жалоба: ${REASONS[r.reason] ?? r.reason}. ${WHAT[r.type]} @${r.handle ?? '?'}, жалоб ${r.times}${r.hidden ? ', уже скрыто до твоего решения' : ''}`;
        const kb = new InlineKeyboard();
        if (r.type !== 'user') kb.text('Убрать', `mod:remove:${id}`);
        kb.text('Оставить', `mod:keep:${id}`).row().text('Закрыть профиль автора', `mod:mute:${id}`);
        await bot.api.sendMessage(config.ADMIN_TG_ID, `${head}\n\n${r.text.slice(0, 1500)}`, { reply_markup: kb, link_preview_options: { is_disabled: true } });
      },
    } satisfies BotVoice,
    notify,
    remind,
    // Файлом, а не фотографией: Telegram сжал бы мелкие полоски листа. false — бот выключен
    async sendPicture(tgId: number, jpeg: Buffer, lang: Lang, kind: 'year' | 'block' | 'review' | 'quiz' = 'year') {
      try {
        await bot.api.sendDocument(tgId, new InputFile(jpeg, 'kinokubrik.jpg'), { caption: T.picture[kind][lang] });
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
