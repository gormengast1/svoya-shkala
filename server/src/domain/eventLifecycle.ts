// Жизнь события и фишки вокруг него (docs/events.md). Чистая логика, без базы.

import type { ParsedPost, ParsedSession } from './eventText.ts';

export type EventStatus = 'draft' | 'review' | 'published' | 'cancelled' | 'past';
export type Role = 'user' | 'organizer' | 'admin';
export type Visibility = 'public' | 'invite';

/** Куда попадает событие после «Опубликовать». */
export function publishTarget(role: Role, visibility: Visibility): EventStatus {
  if (visibility === 'invite') return 'published'; // домашний показ видят только приглашённые
  return role === 'user' ? 'review' : 'published';
}

const ALLOWED: Record<EventStatus, EventStatus[]> = {
  draft: ['review', 'published', 'cancelled'],
  review: ['published', 'draft', 'cancelled'],
  published: ['cancelled', 'past', 'published'], // published → published = перенос
  cancelled: [],
  past: [],
};

export function canTransition(from: EventStatus, to: EventStatus, who: { role: Role; owner: boolean }): boolean {
  if (!ALLOWED[from].includes(to)) return false;
  if (who.role === 'admin') return true;
  if (!who.owner) return false;
  if (from === 'review' && to === 'published') return false; // одобряет только админ
  if (from === 'draft' && to === 'published') return who.role === 'organizer';
  return true;
}

/** Адрес домашнего показа: хозяину — всегда, подтверждённому гостю — за 3 часа до начала. */
export const HOME_ADDRESS_HOURS = 3;
export function homeAddressVisible(now: Date, startsAt: Date, who: { host: boolean; confirmed: boolean }): boolean {
  if (who.host) return true;
  return who.confirmed && now.getTime() >= startsAt.getTime() - HOME_ADDRESS_HOURS * 3600_000;
}

/** Отметка «был» по QR: от 30 минут до начала до часа после конца. */
export function checkinOpen(now: Date, startsAt: Date, durationMin = 150): boolean {
  const t = now.getTime(), s = startsAt.getTime();
  return t >= s - 30 * 60_000 && t <= s + (durationMin + 60) * 60_000;
}

/** «После показа» открыто сутки после конца. */
export function afterShowOpen(now: Date, startsAt: Date, durationMin = 150): boolean {
  const end = startsAt.getTime() + durationMin * 60_000;
  return now.getTime() >= end && now.getTime() <= end + 24 * 3600_000;
}

/** Шкала зала: средняя оценка пришедших против общей средней фильма. */
export function hallScale(attendees: readonly number[], globalMean: number | null): { mean: number; delta: number | null; n: number } | null {
  if (attendees.length < 3) return null;
  const mean = Math.round((attendees.reduce((s, r) => s + r, 0) / attendees.length) * 10) / 10;
  return { mean, delta: globalMean == null ? null : Math.round((mean - globalMean) * 10) / 10, n: attendees.length };
}

/** «Зал разделился»: четверть пришедших поставили ≤ 2, четверть — ≥ 4,5. */
export function hallSplit(attendees: readonly number[]): boolean {
  if (attendees.length < 4) return false;
  const low = attendees.filter((r) => r <= 2).length / attendees.length;
  const high = attendees.filter((r) => r >= 4.5).length / attendees.length;
  return low >= 0.25 && high >= 0.25;
}

/** «Успеваю к встрече»: сколько страниц в день читать до книжной встречи. */
export function readingPace(pagesLeft: number, now: Date, meetingAt: Date): { perDay: number; days: number } | null {
  const days = Math.ceil((meetingAt.getTime() - now.getTime()) / 864e5);
  if (days <= 0 || pagesLeft <= 0) return null;
  return { perDay: Math.ceil(pagesLeft / days), days };
}

/** Серия: каждые N дней (неделя по умолчанию), count сеансов от первой даты. */
export function seriesDates(first: string, time: string, count: number, everyDays = 7): string[] {
  const [y, m, d] = first.split('-').map(Number) as [number, number, number];
  return Array.from({ length: Math.min(count, 52) }, (_, i) => {
    const t = new Date(Date.UTC(y, m - 1, d + i * everyDays));
    return `${t.toISOString().slice(0, 10)}T${time}`;
  });
}

/** «Лишний билет» видят люди, у кого фильм в «Хочу» и вкус похож; не больше 20. */
export function spareTicketAudience<T extends { wants: boolean; score: number | null; going: boolean; blocked: boolean }>(people: readonly T[]): T[] {
  return people
    .filter((p) => p.wants && !p.going && !p.blocked)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 20);
}

// ---------- слой 2: ИИ поверх правил ----------

export interface AiSession {
  date?: string;
  time?: string;
  title?: string;
}
export interface AiPost {
  sessions?: AiSession[];
  place?: string;
  kind?: string;
  price?: number | null;
  langs?: string[];
}
export interface DraftSession extends ParsedSession {
  check: ('date' | 'time' | 'title')[]; // поля, где правила и ИИ разошлись или поле взял только ИИ
}

/**
 * Склейка: сеансы, которые нашли правила, — основа. ИИ может добавить сеанс, которого правила не нашли
 * (тогда все поля «проверь»), и исправить название (тогда «проверь» на названии). Даты и время ИИ
 * не переписывает: если ИИ дал другое время — пометка, а не замена.
 */
export function mergeAi(rules: ParsedPost, ai: AiPost | null): { sessions: DraftSession[]; place: string | null } {
  const base: DraftSession[] = rules.sessions.map((s) => ({ ...s, check: [] }));
  if (!ai?.sessions?.length) return { sessions: base, place: ai?.place ?? null };
  const norm = (s: string) => s.toLowerCase().replace(/[«»"]/g, '').trim();
  for (const a of ai.sessions) {
    if (!a.date || !a.time || !a.title) continue;
    const same = base.find((b) => b.date === a.date && b.time === a.time);
    if (same) {
      if (norm(same.title) !== norm(a.title) && !norm(a.title).includes(norm(same.title))) same.check.push('title');
      continue;
    }
    const sameTitle = base.find((b) => norm(b.title) === norm(a.title));
    if (sameTitle) {
      if (sameTitle.date !== a.date) sameTitle.check.push('date');
      if (sameTitle.time !== a.time) sameTitle.check.push('time');
      continue;
    }
    base.push({ date: a.date, time: a.time, title: a.title, hall: null, year: null, check: ['date', 'time', 'title'] });
  }
  base.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  return { sessions: base, place: ai.place ?? null };
}
