import { Bot, InlineKeyboard } from 'grammy';
import { eq } from 'drizzle-orm';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { auditLog, datingProfiles, eventSources, events, reports } from '../db/schema.ts';
import { normalizeChannel } from '../domain/telegramPreview.ts';
import { inArray } from 'drizzle-orm';

// Основной бот: вход в Mini App, уведомления со ссылками startapp, приём файлов импорта.
export type PostImporter = (tgId: number, text: string) => Promise<{ text: string; draftId: string | null }>;

export function createMainBot(config: Config, importer?: PostImporter) {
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

  // Пересланный пост или вставленный анонс → черновики событий (docs/events.md).
  const looksLikeAnnounce = (t: string) => /«[^»]+»|—\s*[A-Z]/.test(t) && /\d{1,2}:\d{2}|\d\s*[ap]\.?m/i.test(t);
  bot.on(['message:text', 'message:caption'], async (ctx) => {
    const text = ctx.message.text ?? ctx.message.caption ?? '';
    const forwarded = Boolean(ctx.message.forward_origin);
    if (importer && ctx.from && (forwarded || looksLikeAnnounce(text))) {
      const r = await importer(ctx.from.id, text);
      return ctx.reply(r.text, { reply_markup: r.draftId ? open(`draft_${r.draftId}`) : open('event-new') });
    }
    return ctx.reply('Я присылаю новые серии, показы и итоги. Перешли мне анонс показа — соберу афишу. Всё остальное — в приложении', { reply_markup: open() });
  });

  return {
    bot,
    open,
    async notify(tgId: number, text: string, startParam?: string) {
      await bot.api.sendMessage(tgId, text, { reply_markup: open(startParam) });
    },
  };
}

// Админ-бот: модерация анкет и жалоб. Отвечает только владельцу (ADMIN_TG_ID).
export function createAdminBot(config: Config, db: Db, poll?: (channel?: string) => Promise<void>) {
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

  // Каналы для автосбора афиши:
  // /source @ilhom_theatre [trusted] [Место по умолчанию] · /sources · /source_off канал · /source_on канал · /poll [канал]
  bot.command('source', async (ctx) => {
    const [raw, ...rest] = (ctx.match ?? '').trim().split(/\s+/);
    const channel = raw ? normalizeChannel(raw) : null;
    if (!channel) return ctx.reply('Формат: /source @канал [trusted] [место по умолчанию]');
    const trusted = rest[0] === 'trusted';
    const place = (trusted ? rest.slice(1) : rest).join(' ') || null;
    await db.insert(eventSources).values({ channel, trusted, defaultPlace: place })
      .onConflictDoUpdate({ target: eventSources.channel, set: { trusted, defaultPlace: place, enabled: true, failures: 0 } });
    await log('source.add', { channel, trusted, place });
    await ctx.reply(`@${channel} добавлен${trusted ? ' — сразу в афишу' : ' — через проверку'}${place ? `, место: ${place}` : ''}. Первый сбор сейчас`);
    if (poll) await poll(channel);
  });
  bot.command('sources', async (ctx) => {
    const list = await db.query.eventSources.findMany();
    if (!list.length) return ctx.reply('Каналов нет. Добавить: /source @канал');
    await ctx.reply(list.map((s) => `${s.enabled ? '●' : '○'} @${s.channel}${s.trusted ? ' · доверенный' : ''}${s.defaultPlace ? ` · ${s.defaultPlace}` : ''}${s.lastCheckedAt ? ` · проверен ${s.lastCheckedAt.toISOString().slice(5, 16).replace('T', ' ')}` : ''}${s.lastError ? ` · ошибка: ${s.lastError}` : ''}`).join('\n'));
  });
  bot.command(['source_off', 'source_on'], async (ctx) => {
    const channel = normalizeChannel((ctx.match ?? '').trim());
    if (!channel) return ctx.reply('Укажите канал');
    const on = ctx.message?.text?.startsWith('/source_on') ?? false;
    await db.update(eventSources).set({ enabled: on, failures: 0 }).where(eq(eventSources.channel, channel));
    await log(on ? 'source.on' : 'source.off', { channel });
    await ctx.reply(on ? `@${channel} снова собираем` : `@${channel} выключен`);
  });
  bot.command('poll', async (ctx) => {
    const channel = normalizeChannel((ctx.match ?? '').trim()) ?? undefined;
    if (poll) await poll(channel);
    await ctx.reply('Собираю — новые сеансы придут сюда на проверку');
  });

  bot.callbackQuery(/^event:(approve|reject):(.+)$/, async (ctx) => {
    const [, action, ids] = ctx.match;
    const list = ids!.split(',');
    await db.update(events).set({ status: action === 'approve' ? 'published' : 'cancelled' }).where(inArray(events.id, list));
    await log(`event.${action}`, { ids: list });
    await ctx.editMessageReplyMarkup();
    await ctx.answerCallbackQuery(action === 'approve' ? 'В афише' : 'Отклонено');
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
    async askEvents(ids: string[], summary: string) {
      // callback_data до 64 байт: одобряем пачкой по первым двум id, остальное — по одному
      for (let i = 0; i < ids.length; i += 1) {
        await bot.api.sendMessage(config.ADMIN_TG_ID, i === 0 ? `События на проверку\n${summary}` : `+ ещё сеанс ${i + 1}`, {
          reply_markup: new InlineKeyboard().text('Одобрить', `event:approve:${ids[i]}`).text('Отклонить', `event:reject:${ids[i]}`),
        });
        if (i >= 9) break;
      }
    },
    async notifyText(text: string) {
      await bot.api.sendMessage(config.ADMIN_TG_ID, text);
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
