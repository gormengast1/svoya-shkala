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
const WEEKDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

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

export function todayHeading(): string {
  const d = new Date();
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export const runtime = (m: number | null) => (m == null ? null : m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`);

const COUNTRY: Record<string, string> = {
  US: 'США', GB: 'Великобритания', FR: 'Франция', DE: 'Германия', JP: 'Япония', KR: 'Корея', IT: 'Италия', ES: 'Испания', SU: 'СССР',
  RU: 'Россия', UZ: 'Узбекистан', IR: 'Иран', IN: 'Индия', CN: 'Китай', HK: 'Гонконг', TW: 'Тайвань', BR: 'Бразилия', MX: 'Мексика',
  NO: 'Норвегия', SE: 'Швеция', DK: 'Дания', FI: 'Финляндия', PL: 'Польша', HU: 'Венгрия', BE: 'Бельгия', IE: 'Ирландия', LV: 'Латвия',
  CA: 'Канада', AU: 'Австралия', TR: 'Турция', AR: 'Аргентина', KZ: 'Казахстан', GE: 'Грузия', AM: 'Армения', UA: 'Украина',
};
export const country = (c: string) => COUNTRY[c] ?? c;
