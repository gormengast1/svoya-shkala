import { sql, type SQL } from 'drizzle-orm';

// Своё фото обложки важнее найденной картинки, видит его только хозяин.
// Подзапросом, как shownTitle: works без псевдонима.
export const shownPoster = (userId: string): SQL<string | null> => sql<string | null>`coalesce(
  (select u.custom_poster from user_works u where u.work_id = works.id and u.user_id = ${userId}),
  works.poster_path)`;
