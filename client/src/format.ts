// Числа и даты по-русски: «4,5», «1 272», «12 дек».

export const rating = (r: number | null | undefined) => (r == null ? '—' : String(r).replace('.', ','));

export const num = (n: number) => n.toLocaleString('ru-RU').replace(/ /g, ' ');

export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

export const today = () => isoDate(new Date());
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dayLabel(iso: string): string {
  if (iso === today()) return 'Сегодня';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === isoDate(y)) return 'Вчера';
  const [yy, mm, dd] = iso.split('-').map(Number);
  const s = `${dd} ${MONTHS[mm! - 1]!.slice(0, 3)}`;
  return yy === new Date().getFullYear() ? s : `${s} ${yy}`;
}

export function longDate(iso: string): string {
  const [, mm, dd] = iso.split('-').map(Number);
  return `${dd} ${MONTHS[mm! - 1]}`;
}


export const runtime = (m: number | null) => (m == null ? null : m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`);

const COUNTRY: Record<string, string> = {
  US: 'США', GB: 'Великобритания', FR: 'Франция', DE: 'Германия', JP: 'Япония', KR: 'Корея', IT: 'Италия', ES: 'Испания', SU: 'СССР',
  RU: 'Россия', UZ: 'Узбекистан', IR: 'Иран', IN: 'Индия', CN: 'Китай', HK: 'Гонконг', TW: 'Тайвань', BR: 'Бразилия', MX: 'Мексика',
  NO: 'Норвегия', SE: 'Швеция', DK: 'Дания', FI: 'Финляндия', PL: 'Польша', HU: 'Венгрия', BE: 'Бельгия', IE: 'Ирландия', LV: 'Латвия',
  CA: 'Канада', AU: 'Австралия', TR: 'Турция', AR: 'Аргентина', KZ: 'Казахстан', GE: 'Грузия', AM: 'Армения', UA: 'Украина',
};
export const country = (c: string) => COUNTRY[c] ?? c;

export const films = (n: number) => `${num(n)} ${plural(n, 'фильм', 'фильма', 'фильмов')}`;

export const books = (n: number) => `${num(n)} ${plural(n, 'книга', 'книги', 'книг')}`;
export const pages = (n: number) => `${num(n)} ${plural(n, 'страница', 'страницы', 'страниц')}`;
// «3 фильма и 1 книга»: в дневнике они вместе
export function counted(list: { kind?: string }[]): string {
  const b = list.filter((x) => x.kind === 'book').length;
  return [list.length - b > 0 && films(list.length - b), b > 0 && books(b)].filter(Boolean).join(' и ');
}

// «2 ч», «45 мин», «1 ч 40 мин»
export const span = (m: number) => [m >= 60 && `${Math.floor(m / 60)} ч`, (m % 60 || m < 60) && `${m % 60} мин`].filter(Boolean).join(' ');

// Во сколько закончится фильм, если включить сейчас
export const endAt = (m: number) => new Date(Date.now() + m * 60_000).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

export const WEEK = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const WEEK_FULL = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
export const weekday = (iso: string) => (new Date(`${iso}T12:00`).getDay() + 6) % 7;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

// Сколько прошло между просмотрами: «12 дней», «5 месяцев», «2 года и 3 месяца»
export function between(from: string, to: string): string {
  const d = Math.max(1, daysBetween(from, to));
  if (d < 45) return `${d} ${plural(d, 'день', 'дня', 'дней')}`;
  const m = Math.round(d / 30.44);
  if (m < 12) return `${m} ${plural(m, 'месяц', 'месяца', 'месяцев')}`;
  const y = Math.floor(m / 12);
  const rest = m % 12;
  return `${y} ${plural(y, 'год', 'года', 'лет')}${rest ? ` и ${rest} ${plural(rest, 'месяц', 'месяца', 'месяцев')}` : ''}`;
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
