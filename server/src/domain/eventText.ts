// Разбор анонса показа или встречи из поста (Telegram, afisha.uz) правилами — без ИИ.
// Слой 1 из двух (docs/events.md): правила находят даты, время, названия в «ёлочках»,
// цену и способ регистрации; ИИ потом достраивает то, что правила не взяли,
// а расхождения помечаются «проверь». Без ключа ИИ работает только этот слой.

export interface ParsedSession {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  title: string;
  hall: string | null;
  year: number | null; // год фильма из скобок
}

export type EventKind = 'screening' | 'book' | 'talk';
export type ShowLang = 'ru' | 'uz' | 'en' | 'original' | 'subtitles';

export interface ParsedPost {
  sessions: ParsedSession[];
  price: number | null; // сумы, первая (взрослая) цена
  free: boolean;
  registration: 'link' | 'phone' | null;
  phone: string | null;
  url: string | null;
  kind: EventKind;
  langs: ShowLang[];
}

const RU_MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

type Tok =
  | { t: 'date'; at: number; m: number; d: number }
  | { t: 'time'; at: number; v: string }
  | { t: 'title'; at: number; v: string; year: number | null }
  | { t: 'hall'; at: number; v: string };

const pad = (n: number) => String(n).padStart(2, '0');

function ruMonth(word: string): number {
  const w = word.toLowerCase();
  if (w.startsWith('мая') || w === 'май') return 5;
  if (w.startsWith('мар')) return 3;
  return RU_MONTHS.findIndex((p, i) => i !== 4 && w.startsWith(p)) + 1;
}

/** Год даты без года: ближайшая такая дата, не раньше чем за 30 дней до поста. */
export function resolveYear(m: number, d: number, posted: Date): string {
  let y = posted.getUTCFullYear();
  const at = (yy: number) => Date.UTC(yy, m - 1, d);
  if (at(y) < posted.getTime() - 30 * 864e5) y += 1;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function tokens(text: string): Tok[] {
  const out: Tok[] = [];
  const push = (re: RegExp, f: (m: RegExpExecArray) => Tok | null) => {
    for (const m of text.matchAll(re)) {
      const tk = f(m as RegExpExecArray);
      if (tk) out.push(tk);
    }
  };
  // 13 декабря · 4 января
  push(/(?<![\d.])(\d{1,2})\s+(январ[яь]|феврал[яь]|марта?|апрел[яь]|ма[яй]|июн[яь]|июл[яь]|августа?|сентябр[яь]|октябр[яь]|ноябр[яь]|декабр[яь])/gi, (m) => ({ t: 'date', at: m.index!, d: +m[1]!, m: ruMonth(m[2]!) }));
  // 15-dekabr
  push(/(\d{1,2})-(yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr)/gi, (m) => ({ t: 'date', at: m.index!, d: +m[1]!, m: UZ_MONTHS.indexOf(m[2]!.toLowerCase()) + 1 }));
  // Dec 18 · Jan 9
  push(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/g, (m) => ({ t: 'date', at: m.index!, d: +m[2]!, m: EN_MONTHS.indexOf(m[1]!.toLowerCase()) + 1 }));
  // 12.12 · 19.12 (но не 4.2 в рейтинге и не цены)
  push(/(?<![\d:.,])(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?(?![\d.:])/g, (m) => {
    const d = +m[1]!, mo = +m[2]!;
    return d >= 1 && d <= 31 && mo >= 1 && mo <= 12 ? { t: 'date', at: m.index!, d, m: mo } : null;
  });
  // 19:00 · 8:00 PM · 7 pm
  push(/(?<![\d:])(\d{1,2}):(\d{2})(?:\s*([AaPp])\.?[Mm]\.?)?(?![\d:])/g, (m) => {
    let h = +m[1]!;
    const pm = m[3]?.toLowerCase() === 'p';
    if (pm && h < 12) h += 12;
    if (m[3]?.toLowerCase() === 'a' && h === 12) h = 0;
    return h < 24 && +m[2]! < 60 ? { t: 'time', at: m.index!, v: `${pad(h)}:${m[2]}` } : null;
  });
  push(/(?<![\d:])(\d{1,2})\s*([ap])\.?m\.?\b/gi, (m) => {
    let h = +m[1]!;
    if (m[2]!.toLowerCase() === 'p' && h < 12) h += 12;
    return { t: 'time', at: m.index!, v: `${pad(h)}:00` };
  });
  // «Название» (год)
  push(/«([^»]{1,120})»(?:\s*(?:\/\s*[^(\n]{1,60})?\(\s*(\d{4})\s*\))?/g, (m) => ({ t: 'title', at: m.index!, v: m[1]!.trim(), year: m[2] ? +m[2] : null }));
  // — Perfect Days (2023): латиница без кавычек
  push(/[—–-]\s*([A-Z][A-Za-z0-9'’&:,. ]{1,60}?)\s*\((\d{4})\)/g, (m) => ({ t: 'title', at: m.index!, v: m[1]!.trim(), year: +m[2]! }));
  // зал №2
  push(/зал\s*№?\s*(\d+)/gi, (m) => ({ t: 'hall', at: m.index!, v: m[1]! }));
  return out.sort((a, b) => a.at - b.at);
}

/** Сеансы: идём по тексту, помним последнюю дату; название + время + дата = сеанс. */
export function sessionsOf(text: string, posted: Date): ParsedSession[] {
  const res: ParsedSession[] = [];
  let date: { m: number; d: number } | null = null;
  let time: string | null = null;
  let hall: string | null = null;
  let pending: { v: string; year: number | null } | null = null;
  const emit = (title: { v: string; year: number | null }) => {
    if (!date || !time) return false;
    res.push({ date: resolveYear(date.m, date.d, posted), time, title: title.v, hall, year: title.year });
    time = null;
    pending = null;
    return true;
  };
  for (const tk of tokens(text)) {
    if (tk.t === 'date') {
      date = { m: tk.m, d: tk.d };
      time = null;
    } else if (tk.t === 'hall') {
      hall = tk.v;
    } else if (tk.t === 'time') {
      time = tk.v;
      if (pending) emit(pending);
    } else if (!emit(tk)) {
      if (!pending) pending = { v: tk.v, year: tk.year }; // название раньше даты: «Зеркало» … 13 декабря в 19:00
    }
  }
  // склейка одинаковых сеансов (название повторилось в тексте)
  const seen = new Set<string>();
  return res.filter((s) => {
    const k = `${s.date} ${s.time} ${s.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function priceOf(text: string): number | null {
  const re = /(?:(?:стоимост\w*|цена|билет\w*|участие|narxi|tickets?|💸|🎟)[^\d\n]{0,30})?(\d{1,3}(?:[\s ,.]\d{3})+|\d{2,6})\s*(к(?![а-яё])|тыс\w*|сум\w*|so[‘'’`]?m|uzs)?/gi;
  for (const m of text.matchAll(re)) {
    const hasCue = /стоимост|цена|билет|участие|narxi|ticket|💸|🎟/i.test(m[0]);
    const unit = m[2]?.toLowerCase();
    if (!hasCue && !unit) continue;
    let n = +m[1]!.replace(/[\s ,.]/g, '');
    if (unit === 'к' || unit?.startsWith('тыс')) n *= 1000;
    if (n >= 1000 && n <= 5_000_000) return n;
  }
  return null;
}

export function parsePost(text: string, posted: Date): ParsedPost {
  const free = /вход\s+свободный|бесплатн|bepul|free\s+(entry|admission)|участие\s+бесплатное/i.test(text);
  const phoneM = /\(?\+?998\)?[\s\d()−‐–-]{8,}\d/.exec(text);
  const urlM = /(https?:\/\/\S+|t\.me\/\S+)/i.exec(text);
  const byPhone = /(по\s+телефон|телефону|tel\b|phone)/i.test(text) || Boolean(phoneM);
  const byLink = /(по\s+ссылке|ссылк|havola|via\s+link|register|регистрац\w*:)/i.test(text) || Boolean(urlM);
  const kind: EventKind = /книжн\w*\s+клуб|kitob|book\s+club|обсуждаем\s+«/i.test(text)
    ? 'book'
    : /разговор|лекци|встреча\s+с|talk\b/i.test(text)
      ? 'talk'
      : 'screening';
  const langs: ShowLang[] = [];
  if (/на\s+узбекском|o[‘'’]zbek/i.test(text)) langs.push('uz');
  if (/оригинал|original/i.test(text)) langs.push('original');
  if (/субтитр|subtit/i.test(text)) langs.push('subtitles');
  return {
    sessions: sessionsOf(text, posted),
    price: free ? null : priceOf(text),
    free,
    registration: byPhone && phoneM ? 'phone' : byLink ? 'link' : null,
    phone: phoneM ? phoneM[0].replace(/[^\d+]/g, '') : null,
    url: urlM ? urlM[0] : null,
    kind,
    langs,
  };
}

/** Ключ склейки повторов: место + время с точностью до 15 минут + название без кавычек, года и регистра. */
export function dedupKey(place: string, startsAt: Date, title: string): string {
  const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\(\d{4}\)|[«»"'“”.,:;!?—–-]/g, ' ').replace(/\s+/g, ' ').trim();
  const q = Math.round(startsAt.getTime() / (15 * 60_000));
  return `${norm(place)}|${q}|${norm(title)}`;
}
