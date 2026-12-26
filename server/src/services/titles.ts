import { sql } from 'drizzle-orm';

// Название для списков: русское, если есть, иначе оригинальное.
// Подзапросом, а не join: у работы бывает несколько языков, строки не должны множиться.
// Имена колонок словами: в запросе без join drizzle подставляет их без таблицы.
export const shownTitle = sql<string>`coalesce(
  (select t.title from work_texts t where t.work_id = works.id and t.lang = 'ru' limit 1),
  works.original_title)`;
