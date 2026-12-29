// Афиша кинотеатров: разбор страниц goldenpages.uz. Без базы и сети.
// Держимся за ссылки и слова, а не за классы: вёрстку там меняют, а «/afisha/cinema/5/#zal-21» и «60 000 сум» остаются.

export interface Session { time: string; price: number | null; hall: string | null; format: string | null; lang: 'uz' | 'en' | null } // русский показ не помечаем: он обычный
export interface Place { id: number; name: string; sessions: Session[] }
export interface CinemaFilm {
  id: string; // номер на goldenpages.uz
  title: string;
  original: string | null;
  year: number | null;
  runtime: number | null;
  age: string | null;
  genres: string[];
  places: Place[];
}
export type ShownFilm = CinemaFilm & { tmdbId: number | null; poster: string | null };
export interface Afisha { day: string; films: ShownFilm[] }

export const AFISHA = 'https://www.goldenpages.uz/afisha/';
export const filmPage = (id: string) => `${AFISHA}movie/${id}/`;
export const placePage = (id: number) => `${AFISHA}cinema/${id}/`;

// Время ташкентское, где бы ни был телефон. Сеанс в 00:30 стоит в афише вечера, поэтому день кончается в четыре утра
const HERE = 5 * 3600_000;
const NIGHT = 4 * 60;
export const cinemaDay = (now = Date.now()) => new Date(now + HERE - NIGHT * 60_000).toISOString().slice(0, 10);
export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  const x = h! * 60 + m!;
  return x < NIGHT ? x + 1440 : x;
};
export const cinemaNow = (now = Date.now()) => minutesOf(new Date(now + HERE).toISOString().slice(11, 16));
export const ahead = (sessions: readonly Session[], now = cinemaNow()) => sessions.filter((s) => minutesOf(s.time) >= now);

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', ndash: '–', mdash: '—' };
const point = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,6}));/gi, (all, hex: string, dec: string, name: string) =>
    hex ? point(parseInt(hex, 16)) : dec ? point(Number(dec)) : (NAMED[name.toLowerCase()] ?? all));
const line = (s: string) => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const visible = (html: string) => html.replace(/<!--[\s\S]*?-->|<(script|style|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');

// Страница города: какие фильмы идут и какие в городе кинотеатры
export function parseCity(html: string): { films: string[]; places: number[] } {
  const page = visible(html);
  const all = (re: RegExp) => [...new Set([...page.matchAll(re)].map((m) => m[1]!))];
  return { films: all(/\/afisha\/movie\/([a-z\d]{1,40})(?=[/"'?#])/gi), places: all(/\/afisha\/cinema\/(\d{1,6})(?=[/"'?#])/gi).map(Number) };
}

// Страница фильма: города идут подряд, нужный узнаём по номерам его кинотеатров
export function parseFilm(id: string, html: string, city: readonly number[]): CinemaFilm | null {
  const page = visible(html);
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page);
  if (!h1) return null;
  const head = /^(.*?)\s*(?:\((\d{4})\))?$/.exec(line(h1[1]!))!;
  const title = head[1]!;
  if (!title) return null;
  const links = [...page.matchAll(/<a\b[^>]*href=["'][^"']*\/afisha\/cinema\/(\d{1,6})\/?#zal-\d+["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const about = page.slice(h1.index + h1[0].length, links[0]?.index).split(/<\/?(?:p|div|li|ul|dl|dt|dd|h\d|tr|td|th|br|table|section|span|b|strong)\b[^>]*>/i).map(line).filter(Boolean);
  const text = about.join('\n');
  const label = about.findIndex((l) => /^Год производства/i.test(l));
  const original = label > 0 ? about.slice(0, label).find((l) => /\p{L}|\d/u.test(l) && l.length <= 200) ?? null : null;
  const long = /Длительность:?\s*(\d{1,2}):(\d{2})/i.exec(text);
  const genres = /Жанр:?\s*([\s\S]*?)\n[^\n]{2,30}:/i.exec(text)?.[1] ?? '';

  const places = new Map<number, Place>();
  links.forEach((a, i) => {
    const at = Number(a[1]);
    if (!city.includes(at)) return;
    // строка таблицы: дальше неё могут стоять отзывы, а в них тоже бывает «19:30»
    const row = page.slice(a.index + a[0].length, links[i + 1]?.index).split(/<\/tr\s*>|<\/table\s*>/i)[0]!;
    const words = line(row);
    const [name, ...hall] = line(a[2]!).split(/\s*,\s*/);
    if (!name) return;
    const format = /\b(?:IMAX|4DX|[23]D)\b/i.exec(words)?.[0].toUpperCase() ?? null;
    const lang = /узбек/i.test(words) ? 'uz' as const : /англ|оригинал/i.test(words) ? 'en' as const : null;
    const place = places.get(at) ?? { id: at, name, sessions: [] };
    for (const s of words.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)(?:\s*(\d[\d ]{2,9}?)\s*сум)?/gi)) {
      place.sessions.push({ time: `${s[1]!.padStart(2, '0')}:${s[2]}`, price: s[3] ? Number(s[3].replace(/ /g, '')) : null, hall: hall.join(', ') || null, format, lang });
    }
    if (place.sessions.length) places.set(at, place);
  });
  for (const p of places.values()) p.sessions.sort((x, y) => minutesOf(x.time) - minutesOf(y.time));
  return {
    id, title, original: original && original !== title ? original : null,
    year: head[2] ? Number(head[2]) : null,
    runtime: long ? Number(long[1]) * 60 + Number(long[2]) || null : null,
    age: /Возраст:?\s*(\d{1,2}\+)/i.exec(text)?.[1] ?? null,
    genres: genres.split(/[,\n]|\s{2,}/).map((g) => g.trim().toLowerCase()).filter((g) => g && g.length <= 30).slice(0, 4),
    places: [...places.values()].sort((x, y) => y.sessions.length - x.sessions.length || x.id - y.id),
  };
}
