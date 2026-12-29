// Когда бот пишет сам: сводка за прошлый месяц и книга, которую давно не отмечали. Дни по Ташкенту.

export const STALE_DAYS = 14; // столько книга лежит без отметок
export const FORGOTTEN_DAYS = 90; // а такую уже не вспоминаем: человек про неё и сам всё решил
export const BETWEEN_DAYS = 14; // между двумя напоминаниями о книгах

const HOUR = 3_600_000;
export const tashkent = (now: number) => new Date(now + 5 * HOUR).toISOString();

// Отложенный запуск может случиться ночью: тогда молчим до завтра
export const politeHour = (now: number) => {
  const h = Number(tashkent(now).slice(11, 13));
  return h >= 11 && h < 22;
};

// Сводка идёт в первые три дня месяца: если первого запуска не было, придёт второго
export function digestMonth(now: number): string | null {
  const [y, m, d] = tashkent(now).slice(0, 10).split('-').map(Number) as [number, number, number];
  if (d > 3) return null;
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
