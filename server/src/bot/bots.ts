import { Bot, GrammyError, HttpError, InlineKeyboard, InputFile, type Context, type Middleware } from 'grammy';
import { eq } from 'drizzle-orm';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { auditLog, datingProfiles, reports, users } from '../db/schema.ts';
import { cleanMessage, faultsText } from '../services/faults.ts';
import { langOf, type Lang } from '../services/titles.ts';
import { BOT_TEXTS as T } from './texts.ts';
import { PAIR_CODE } from '../domain/pairs.ts';
import { decideEntry, decideReport, stamp } from '../services/moderation.ts';
import { HANDLE } from '../domain/people.ts';
import { getReturns, getStats, returnsText, statsText } from '../services/stats.ts';

export type PeopleNews = 'spliceJoined' | 'spliceTurn' | 'spliceEnd' | 'eventCancelled' | 'eventMoved' | 'mutual' | 'poll';

// Что сервер говорит людям через бота
export interface BotVoice {
  link(payload: string): Promise<string>; // t.me/бот?start=…
  pairJoined(tgId: number, name: string, code: string, lang: Lang): Promise<void>;
  social(tgId: number, lang: Lang, kind: 'follow' | 'comment', name: string): Promise<void>;
  people(tgId: number, lang: Lang, kind: PeopleNews, name: string, to: string): Promise<void>; // игра, показ, клуб, знакомства
  ask(kind: 'org' | 'date', userId: string, at: Date, text: string): Promise<void>; // автору: пустить организатора или анкету
  telegram(tgId: number): Promise<string | null>; // имя в Telegram, если человек его завёл
  report(id: string, r: { type: 'user' | 'review' | 'comment' | 'list' | 'dating'; reason: string; handle: string | null; text: string; times: number; hidden: boolean }): Promise<void>;
}
const REASONS: Record<string, string> = { spam: 'спам', rude: 'грубость', spoiler: 'спойлер без метки', other: 'другое' };
const WHAT = { user: 'Профиль', review: 'Рецензия', comment: 'Ответ', list: 'Список', dating: 'Анкета' };

// Имя человек пишет сам, а сообщение приходит от бота: «evil.com» или «@кто-то» стали бы ссылкой
export const plainName = (s: string) => s.replace(/[^\p{L}\p{M}\p{N} '’ʻʼ-]+/gu, ' ').replace(/\s+/g, ' ').trim() || '…';

// По умолчанию grammy ждёт ответа 500 секунд, функция на Vercel живёт 300
const CLIENT = { client: { timeoutSeconds: 20 } };

// Человек написал боту и тут же заблокировал его: ответить некому, это не сбой. Отдать
// Telegram ошибку нельзя: он будет присылать то же сообщение каждую минуту.
const blocked = (e: unknown) => e instanceof GrammyError && e.error_code === 403;
// Telegram точно не взял сообщение: ответил отказом «попозже» или до него не достучались. Обрыв на полпути
// сюда не входит: сообщение могло дойти, и повтор пришёл бы вторым
const NO_WAY = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH'];
export const notTaken = (e: unknown) =>
  e instanceof GrammyError ? e.error_code === 429 || e.error_code >= 500 : e instanceof HttpError && NO_WAY.includes(String((e.error as { code?: unknown } | null)?.code));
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
  const say = async (ctx: Context, what: 'start' | 'file' | 'any' | 'pair' | 'person' | 'list' | 'quiz' | 'splice' | 'event', startParam?: string) => {
    const lang = await langFor(ctx.from);
    await ctx.reply(T[what][lang], { reply_markup: open(lang, startParam) });
  };

  // Ссылки друзей: ?start=pair_… на выбор вдвоём, ?start=u_… на профиль, ?start=l_… на список, ?start=quiz на киноквиз
  bot.command('start', (ctx) => {
    const p = String(ctx.match ?? '');
    return p.startsWith('pair_') && PAIR_CODE.test(p.slice(5)) ? say(ctx, 'pair', p)
      : p.startsWith('u_') && HANDLE.test(p.slice(2)) ? say(ctx, 'person', p)
      : /^l_[\da-f-]{36}$/.test(p) ? say(ctx, 'list', p)
      : p.startsWith('splice_') && PAIR_CODE.test(p.slice(7)) ? say(ctx, 'splice', p)
      : /^(event|club)_[\da-f-]{36}$/.test(p) ? say(ctx, 'event', p)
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

  // Организатор показов или анкета в знакомствах: пускает только автор
  bot.callbackQuery(/^let:(org|date):(y|n):([\da-f-]{36}):([\da-z]+)$/, async (ctx) => {
    if (!config.ADMIN_TG_ID || ctx.from.id !== config.ADMIN_TG_ID) return void (await ctx.answerCallbackQuery());
    const [, kind, yes, userId, asked] = ctx.match;
    const { said, tell } = await decideEntry(db, kind as 'org' | 'date', userId!, asked!, yes === 'y', ctx.from.id);
    await ctx.answerCallbackQuery(said);
    await ctx.reply(said).catch(() => {});
    if (tell) await notify(tell.tgId, T[kind === 'org' ? 'organizer' : 'dating'][tell.lang](yes === 'y'), kind === 'org' ? 'events' : 'dating', tell.lang).catch((e) => console.error('[bot]', cleanMessage(e)));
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
      people: (tgId, lang, kind, name, to) => notify(tgId, T[kind][lang](plainName(name)), to, lang),
      async ask(kind, userId, at, text) {
        if (!config.ADMIN_TG_ID) return;
        const kb = new InlineKeyboard().text('Пустить', `let:${kind}:y:${userId}:${stamp(at)}`).text('Отказать', `let:${kind}:n:${userId}:${stamp(at)}`);
        await bot.api.sendMessage(config.ADMIN_TG_ID, text.slice(0, 1500), { reply_markup: kb, link_preview_options: { is_disabled: true } });
      },
      // имя спрашиваем у Telegram, а не у телефона: прислать можно было бы и чужое
      async telegram(tgId) {
        const chat = await bot.api.getChat(tgId);
        return 'username' in chat && chat.username ? chat.username : null;
      },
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

export type MainBot = ReturnType<typeof createMainBot>;
