import { z } from 'zod';

// Все настройки — из переменных окружения. Без обязательных сервер не стартует
// и пишет, чего не хватает.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  PUBLIC_URL: z.string().url(),
  MINI_APP_URL: z.string().url(),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET: минимум 32 символа'),
  BOT_TOKEN: z.string().min(1),
  ADMIN_BOT_TOKEN: z.string().min(1),
  ADMIN_TG_ID: z.coerce.number().int(),
  WEBHOOK_SECRET: z.string().min(16),
  TMDB_TOKEN: z.string().min(1),
  GOOGLE_BOOKS_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('claude-sonnet-5-5'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Не хватает настроек в .env:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
