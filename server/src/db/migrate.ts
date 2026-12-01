import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client.ts';

// Применяет миграции из папки drizzle/ (создаются командой npm run db:generate).
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL не задан');
const { db, pool } = createDb(url);
await migrate(db, { migrationsFolder: new URL('../../drizzle', import.meta.url).pathname });
await pool.end();
console.log('Миграции применены');
