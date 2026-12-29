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
// Сколько ещё читать, минут: с точностью до пяти, чаще всё равно неправда. perPage — своя скорость, если засекал время
export const minutesLeft = (page: number, pages: number, perPage: number | null = null) => Math.max(5, Math.round(((pages - page) * (perPage ?? MIN_PER_PAGE)) / 5) * 5);

export const SPEED_MIN = 30; // по пяти минутам о скорости не судят
// Своя скорость, минут на страницу. Быстрее 6 секунд и медленнее 15 минут — забытый секундомер, а не чтение
export function perPage(pages: number, minutes: number): number | null {
  if (minutes < SPEED_MIN || pages <= 0) return null;
  const x = minutes / pages;
  return x >= 0.1 && x <= 15 ? x : null;
}

// Номер книги с обложки: 10 или 13 цифр, черту и пробелы не считаем
export function isbnOf(q: string): string | null {
  const s = q.replace(/^\s*isbn[:\s-]*/i, '').replace(/[\s-]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return [...s].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0 ? s : null;
  if (/^\d{9}[\dX]$/.test(s)) return [...s].reduce((n, c, i) => n + (c === 'X' ? 10 : Number(c)) * (10 - i), 0) % 11 === 0 ? s : null;
  return null;
}

// Книга этого автора: совпали все слова имени, порядок не важен («Толстой Лев», «Лев Толстой»).
// «Л. Н. Толстой» тоже он: инициалы сверяем по первой букве
export function byAuthor(name: string, authors: readonly string[]): boolean {
  const cut = (s: string) => flat(s).split(' ').filter(Boolean);
  const mine = cut(name);
  const last = (l: string[]) => l.filter((w) => w.length > 1);
  return authors.some((a) => {
    const his = cut(a);
    const [x, y] = [last(mine), last(his)];
    if (!x.length || !y.length) return false;
    const [few, many] = x.length <= y.length ? [mine, his] : [his, mine];
    const long = last(few);
    if (!long.every((w) => many.includes(w))) return false;
    if (long.length > 1 || many.length === 1) return true;
    return few.some((i) => i.length === 1 && many.some((w) => w.startsWith(i) && !long.includes(w))); // одной фамилии мало
  });
}

// Через сколько дней дочитаешь, если читать как в последнюю неделю. week: страниц по дням
export function daysLeft(page: number, pages: number, week: number[]): number | null {
  const sum = week.reduce((a, b) => a + b, 0);
  return sum > 0 && pages > page ? Math.ceil(((pages - page) * week.length) / sum) : null;
}
