// Раздел «Люди»: лента общих событий, друзей и знакомств (docs/people.md).
// Здесь — чистая логика без базы: состояние карточки знакомств,
// порядок «Идёте вместе?», кто кому виден на показе.

export const DAILY_CARDS = 12;
export const GO_TOGETHER_MAX = 3;
export const FEED_DAYS = 14;

export interface DatingProfileState {
  enabled: boolean;
  approved: boolean;
  paused: boolean;
}

export type DatingEntry =
  | { kind: 'no-profile' }
  | { kind: 'moderation' }
  | { kind: 'paused' }
  | { kind: 'limit'; nextAt: string }
  | { kind: 'nobody' }
  | { kind: 'ready'; left: number; mutualNew: number };

/** Что показывать на карточке «Знакомства» в ленте. */
export function datingEntry(
  profile: DatingProfileState | null,
  swipesLast24h: { count: number; oldestAt: Date | null },
  candidates: number,
  mutualNew: number,
): DatingEntry {
  if (!profile?.enabled) return { kind: 'no-profile' };
  if (!profile.approved) return { kind: 'moderation' };
  if (profile.paused) return { kind: 'paused' };
  const left = Math.max(0, DAILY_CARDS - swipesLast24h.count);
  if (left === 0) {
    const base = swipesLast24h.oldestAt ?? new Date();
    return { kind: 'limit', nextAt: new Date(base.getTime() + 24 * 3600 * 1000).toISOString() };
  }
  if (candidates === 0 && mutualNew === 0) return { kind: 'nobody' };
  return { kind: 'ready', left: Math.min(left, candidates), mutualNew };
}

export interface Attendee {
  userId: string;
  score: number | null; // совпадение вкуса 0…1, null — мало оценок
  onlySameEvent: boolean;
  blocked: boolean; // блокировка в любую сторону
  swiped: boolean; // я уже ответил
  datingReady: boolean; // анкета включена, одобрена, не на паузе
}

/**
 * «Идёте вместе?»: люди с открытой анкетой, которые идут на тот же показ.
 * Видно только тому, кто сам нажал «Иду» и у кого есть своя одобренная анкета.
 */
export function goTogether(viewerGoing: boolean, viewerDatingReady: boolean, people: readonly Attendee[]): Attendee[] {
  if (!viewerGoing || !viewerDatingReady) return [];
  return people
    .filter((p) => p.datingReady && !p.blocked && !p.swiped)
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    .slice(0, GO_TOGETHER_MAX);
}

/** Анкету с «только на одном показе» видят лишь те, кто идёт на тот же показ. */
export function visibleInFeed(candidate: { onlySameEvent: boolean }, sharedGoingEvents: number): boolean {
  return !candidate.onlySameEvent || sharedGoingEvents > 0;
}

export interface FeedCounts {
  going: number;
  goTogether: number;
  screenings: number;
  books: number;
  friends: number;
  dating: DatingEntry;
}

/** Пустая лента: нет событий, друзей и своей анкеты — показываем один блок «Начните». */
export function feedIsEmpty(c: FeedCounts): boolean {
  return c.going + c.goTogether + c.screenings + c.books + c.friends === 0 && c.dating.kind === 'no-profile';
}

/** «2 с похожим вкусом»: считаем тех, у кого совпадение не ниже порога. */
export const SIMILAR_TASTE = 0.6;
export function similarCount(scores: readonly (number | null)[]): number {
  return scores.filter((s) => s != null && s >= SIMILAR_TASTE).length;
}
