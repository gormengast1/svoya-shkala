import { lang, tr } from './i18n.ts';
// Числа и даты: «4,5», «1 272», «12 дек». Порядок слов в датах задаёт словарь.

// «4,5» у нас и у узбеков, «4.5» по-английски
export const dec = (n: number) => (lang === 'en' ? String(n) : String(n).replace('.', ','));
export const rating = (r: number | null | undefined) => (r == null ? '—' : dec(r));

export const num = (n: number) => n.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU').replace(/ /g, ' ');

export function plural(n: number, one: string, few: string, many: string) {
  if (lang !== 'ru') return tr(`n:${lang === 'en' && n !== 1 ? few : one}`); // в словаре две формы: «n:раз» и «n:раза»
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

const MONTHS = [tr('января'), tr('февраля'), tr('марта'), tr('апреля'), tr('мая'), tr('июня'), tr('июля'), tr('августа'), tr('сентября'), tr('октября'), tr('ноября'), tr('декабря')];
export const MONTHS_NOM = [tr('Январь'), tr('Февраль'), tr('Март'), tr('Апрель'), tr('Май'), tr('Июнь'), tr('Июль'), tr('Август'), tr('Сентябрь'), tr('Октябрь'), tr('Ноябрь'), tr('Декабрь')];

// «янв», «Jan»; у узбеков июнь и июль различает только четвёртая буква
export const monthShort = (m: number) => (lang === 'en' ? MONTHS_NOM[m]!.slice(0, 3) : MONTHS_NOM[m]!.slice(0, lang === 'uz' ? 4 : 3).toLowerCase());

export const today = () => isoDate(new Date());
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// «27 декабря», «27-dekabr», «27 December»
const date = (d: number, month: string) => (lang === 'uz' ? `${d}-${month}` : `${d} ${month}`);

export function dayLabel(iso: string): string {
  if (iso === today()) return tr('Сегодня');
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === isoDate(y)) return tr('Вчера');
  const [yy, mm, dd] = iso.split('-').map(Number);
  const s = date(dd!, MONTHS[mm! - 1]!.slice(0, 3));
  return yy === new Date().getFullYear() ? s : `${s} ${yy}`;
}

export function longDate(iso: string): string {
  const [, mm, dd] = iso.split('-').map(Number);
  return date(dd!, MONTHS[mm! - 1]!);
}


export const runtime = (m: number | null) => (m == null ? null : m < 60 ? tr('{0} мин', m) : tr('{0} ч {1} мин', Math.floor(m / 60), m % 60));

const COUNTRY: Record<string, string> = {
  US: tr('США'), GB: tr('Великобритания'), FR: tr('Франция'), DE: tr('Германия'), JP: tr('Япония'), KR: tr('Корея'), IT: tr('Италия'), ES: tr('Испания'), SU: tr('СССР'), XC: tr('Чехословакия'), YU: tr('Югославия'), XG: tr('ГДР'),
  RU: tr('Россия'), UZ: tr('Узбекистан'), IR: tr('Иран'), IN: tr('Индия'), CN: tr('Китай'), HK: tr('Гонконг'), TW: tr('Тайвань'), BR: tr('Бразилия'), MX: tr('Мексика'),
  NO: tr('Норвегия'), SE: tr('Швеция'), DK: tr('Дания'), FI: tr('Финляндия'), PL: tr('Польша'), HU: tr('Венгрия'), BE: tr('Бельгия'), IE: tr('Ирландия'), LV: tr('Латвия'),
  CA: tr('Канада'), AU: tr('Австралия'), TR: tr('Турция'), AR: tr('Аргентина'), KZ: tr('Казахстан'), GE: tr('Грузия'), AM: tr('Армения'), UA: tr('Украина'),
};
// Стран больше, чем в списке: остальные называет сам телефон
const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' }) : null;
export function country(c: string): string {
  try {
    return COUNTRY[c] ?? names?.of(c) ?? c;
  } catch {
    return c;
  }
}

// Жанры приходят от TMDB русскими словами. Незнакомый показываем как есть.
export const genre = (g: string) => tr(`g:${g.toLowerCase()}`).replace(/^g:/, '');

export const films = (n: number) => `${num(n)} ${plural(n, 'фильм', 'фильма', 'фильмов')}`;

export const books = (n: number) => `${num(n)} ${plural(n, 'книга', 'книги', 'книг')}`;
export const shows = (n: number) => `${num(n)} ${plural(n, 'сериал', 'сериала', 'сериалов')}`;
export const seasons = (n: number) => `${num(n)} ${plural(n, 'сезон', 'сезона', 'сезонов')}`;
export const eps = (n: number) => `${num(n)} ${plural(n, 'серия', 'серии', 'серий')}`;
// «1 фильм, 2 сериала и 3 книги»
const all = (xs: (string | false)[]) => {
  const list = xs.filter(Boolean);
  return list.length < 3 ? and(list) : and([list.slice(0, -1).join(', '), list.at(-1)!]);
};
export const pages = (n: number) => `${num(n)} ${plural(n, 'страница', 'страницы', 'страниц')}`;
export const and = (xs: (string | false)[]) => xs.filter(Boolean).join(tr(' и '));
// «3 фильма и 1 книга»: в дневнике они вместе. Повтор второй раз не считаем, как в итогах
export function counted(list: { kind?: string; workId: string }[]): string {
  const b = new Set(list.filter((x) => x.kind === 'book').map((x) => x.workId)).size;
  const s = new Set(list.filter((x) => x.kind === 'series').map((x) => x.workId)).size;
  const f = new Set(list.filter((x) => (x.kind ?? 'film') === 'film').map((x) => x.workId)).size;
  return all([f > 0 && films(f), s > 0 && shows(s), b > 0 && books(b)]);
}

// «2 ч», «45 мин», «1 ч 40 мин»
export const span = (m: number) => [m >= 60 && tr('{0} ч', Math.floor(m / 60)), (m % 60 || m < 60) && tr('{0} мин', m % 60)].filter(Boolean).join(' ');

// Во сколько закончится фильм, если включить сейчас
export const endAt = (m: number) => new Date(Date.now() + m * 60_000).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

export const WEEK = [tr('пн'), tr('вт'), tr('ср'), tr('чт'), tr('пт'), tr('сб'), tr('вс')];
export const WEEK_FULL = [tr('понедельник'), tr('вторник'), tr('среда'), tr('четверг'), tr('пятница'), tr('суббота'), tr('воскресенье')];
export const weekday = (iso: string) => (new Date(`${iso}T12:00`).getDay() + 6) % 7;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

// Сколько прошло между просмотрами: «12 дней», «5 месяцев», «2 года 3 месяца»
export function between(from: string, to: string): string {
  const d = Math.max(1, daysBetween(from, to));
  if (d < 45) return `${d} ${plural(d, 'день', 'дня', 'дней')}`;
  const m = Math.round(d / 30.44);
  if (m < 12) return `${m} ${plural(m, 'месяц', 'месяца', 'месяцев')}`;
  const y = Math.floor(m / 12);
  const rest = m % 12;
  return `${y} ${plural(y, 'год', 'года', 'лет')}${rest ? ` ${rest} ${plural(rest, 'месяц', 'месяца', 'месяцев')}` : ''}`;
}

export function fullDate(iso: string): string {
  const y = iso.slice(0, 4);
  return `${longDate(iso)}${y === today().slice(0, 4) ? '' : ` ${y}`}`;
}

// Map.groupBy нет на iPhone со старой iOS
export function groupBy<T>(items: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of items) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}
