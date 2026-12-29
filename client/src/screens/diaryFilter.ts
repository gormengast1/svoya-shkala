import type { DiaryItem } from '../api/types.ts';

// Отбор в ленте дневника. Условия складываются: «нравится» и «повтор» значит и то и другое сразу
export interface DiaryFilter { rating: string; kind: string; liked: boolean; rewatch: boolean; review: boolean } // rating: '' любая, 'none' без оценки
export const OFF: DiaryFilter = { rating: '', kind: '', liked: false, rewatch: false, review: false };

export const isOff = (f: DiaryFilter) => !f.rating && !f.kind && !f.liked && !f.rewatch && !f.review;

// у отметок серий нет ни оценки, ни рецензии: отбор по ним серии прячет
export const fits = (e: DiaryItem, f: DiaryFilter) =>
  (!e.episodes || (!f.rating && !f.liked && !f.rewatch && !f.review)) &&
  (!f.rating || (f.rating === 'none' ? e.rating == null : e.rating === Number(f.rating))) &&
  (!f.kind || (e.kind ?? 'film') === f.kind) &&
  (!f.liked || e.liked) && (!f.rewatch || e.rewatch) && (!f.review || !!e.hasReview);

// Отбор одной строкой, для адреса: «r=4.5,kind=book,liked»
export const writeFilter = (f: DiaryFilter): string =>
  [f.rating && `r=${f.rating}`, f.kind && `kind=${f.kind}`, ...(['liked', 'rewatch', 'review'] as const).map((k) => f[k] && k)].filter(Boolean).join();
export function readFilter(s: string): DiaryFilter {
  const has = new Set(s.split(','));
  return {
    rating: /(?:^|,)r=(none|[1-4](?:\.5)?|0\.5|5)(?:,|$)/.exec(s)?.[1] ?? '',
    kind: ['film', 'series', 'book'].find((k) => has.has(`kind=${k}`)) ?? '',
    liked: has.has('liked'), rewatch: has.has('rewatch'), review: has.has('review'),
  };
}
