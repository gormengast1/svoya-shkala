import type { DiaryItem } from '../api/types.ts';

// Отбор в ленте дневника. Условия складываются: «нравится» и «повтор» значит и то и другое сразу
export interface DiaryFilter { rating: string; kind: string; liked: boolean; rewatch: boolean; review: boolean } // rating: '' любая, 'none' без оценки
export const OFF: DiaryFilter = { rating: '', kind: '', liked: false, rewatch: false, review: false };

export const isOff = (f: DiaryFilter) => !f.rating && !f.kind && !f.liked && !f.rewatch && !f.review;

export const fits = (e: DiaryItem, f: DiaryFilter) =>
  (!f.rating || (f.rating === 'none' ? e.rating == null : e.rating === Number(f.rating))) &&
  (!f.kind || (e.kind === 'book') === (f.kind === 'book')) &&
  (!f.liked || e.liked) && (!f.rewatch || e.rewatch) && (!f.review || !!e.hasReview);
