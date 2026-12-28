import { createHmac } from 'node:crypto';
import { z } from 'zod';

// Все настройки — из переменных окружения. Без обязательных сервер не стартует
// и пишет, чего не хватает.
// Для запуска хватает базы, основного бота и ключа TMDB.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  PUBLIC_URL: z.string().url(),
  MINI_APP_URL: z.string().url(),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32, 'минимум 32 символа'),
  BOT_TOKEN: z.string().min(1),
  // Кого пускать: номера Telegram через запятую или «all». Пусто — никого.
  ACCESS: z.string().default(''),
  // Номер автора в Telegram: только ему бот отвечает на /stats
  ADMIN_TG_ID: z.coerce.number().int().optional(),
  // Второй бот нужен только для модерации знакомств и жалоб
  ADMIN_BOT_TOKEN: z.string().min(1).optional(),
  PEOPLE: z.enum(['on', 'off']).default('off'), // показы и знакомства
  READER: z.enum(['off', 'admin', 'all']).default('off'), // читалка: никому, только ADMIN_TG_ID, всем
  WEBHOOK_SECRET: z.string().min(16),
  TMDB_TOKEN: z.string().min(1),
  GOOGLE_BOOKS_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('claude-sonnet-5-5'),
});

export type Config = z.infer<typeof schema>;

export const readerFor = (c: Config, tgId: number) => c.READER === 'all' || (c.READER === 'admin' && c.ADMIN_TG_ID === tgId);

// Секреты, которые незачем просить у человека, выводим из токена бота: меняется он, меняются и они.
const derived = (token: string, what: string) => createHmac('sha256', token).update(`kinokubrik:${what}`).digest('hex');

export function loadConfig(raw: NodeJS.ProcessEnv = process.env): Config {
  // пустая строка в настройках — то же, что её нет; пробелы вокруг вставленного токена убираем
  const env = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v));
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (host) env.PUBLIC_URL ??= `https://${host}`;
  if (host) env.MINI_APP_URL ??= `https://${host}/`;
  // Чужую книгу держит запрет скриптов и сети (CSP), а его ставит только сборка для Vercel
  if (!host) env.READER = 'off';
  env.TMDB_TOKEN ??= env.TMDB_API_KEY!;
  if (env.BOT_TOKEN) {
    env.SESSION_SECRET ??= derived(env.BOT_TOKEN, 'session');
    env.WEBHOOK_SECRET ??= derived(env.BOT_TOKEN, 'webhook');
  }
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Не хватает настроек:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
