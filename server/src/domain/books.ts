// Одна и та же ли это книга и сколько её ещё читать. Без базы и сети.

const flat = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/['’‘ʻʼ`"«»“”]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const wordsOf = (s: string) => flat(s).split(' ').filter((w) => w.length > 1);

// Подзаголовок и пометки издания не делают книгу другой: «Дюна (сборник)», «Лавр: роман»
const core = (title: string) => flat(title.split(/[:([]|\. /)[0]!) || flat(title);
const names = (authors: string[]) => authors.flatMap(wordsOf).filter((w) => w.length > 3);

export function sameBook(a: { title: string; authors: string[] }, b: { title: string; authors: string[] }): boolean {
  if (core(a.title) !== core(b.title)) return false;
  const x = names(a.authors);
  const y = names(b.authors);
  if (!x.length || !y.length) return !x.length && !y.length;
  return x.some((w) => y.includes(w));
}

const MIN_PER_PAGE = 2;
// Сколько ещё читать, минут: с точностью до пяти, чаще всё равно неправда
export const minutesLeft = (page: number, pages: number) => Math.max(5, Math.round(((pages - page) * MIN_PER_PAGE) / 5) * 5);

// Через сколько дней дочитаешь, если читать как в последнюю неделю. week: страниц по дням
export function daysLeft(page: number, pages: number, week: number[]): number | null {
  const sum = week.reduce((a, b) => a + b, 0);
  return sum > 0 && pages > page ? Math.ceil(((pages - page) * week.length) / sum) : null;
}
