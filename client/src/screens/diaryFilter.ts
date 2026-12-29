import type { DiaryItem } from '../api/types.ts';

// Отбор в ленте дневника. Условия складываются: «нравится» и «повтор» значит и то и другое сразу
export interface DiaryFilter { rating: string; kind: string; liked: boolean; rewatch: boolean; review: boolean } // rating: '' любая, 'none' без оценки
export const OFF: DiaryFilter = { rating: '', kind: '', liked: false, rewatch: false, review: false };

export const isOff = (f: DiaryFilter) => !f.rating && !f.kind && !f.liked && !f.rewatch && !f.review;

export const fits = (e: DiaryItem, f: DiaryFilter) =>
  (!f.rating || (f.rating === 'none' ? e.rating == null : e.rating === Number(f.rating))) &&
  (!f.kind || (e.kind === 'book') === (f.kind === 'book')) &&
  (!f.liked || e.liked) && (!f.rewatch || e.rewatch) && (!f.review || !!e.hasReview);

// Отбор одной строкой, для адреса: «r=4.5,kind=book,liked»
export const writeFilter = (f: DiaryFilter): string =>
  [f.rating && `r=${f.rating}`, f.kind && `kind=${f.kind}`, ...(['liked', 'rewatch', 'review'] as const).map((k) => f[k] && k)].filter(Boolean).join();
export function readFilter(s: string): DiaryFilter {
  const has = new Set(s.split(','));
  return {
    rating: /(?:^|,)r=(none|[1-4](?:\.5)?|0\.5|5)(?:,|$)/.exec(s)?.[1] ?? '',
    kind: has.has('kind=book') ? 'book' : has.has('kind=film') ? 'film' : '',
    liked: has.has('liked'), rewatch: has.has('rewatch'), review: has.has('review'),
  };
}
