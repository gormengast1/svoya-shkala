// Анкета в ленте знакомств — как карточка из ролика «If Letterboxd was a dating app»:
// фраза, четыре любимых, три цифры, «недавно», шуточная метрика и % совпадения.
// Имя и фото на карточке не показываем (см. privacy.datingVisible): имя — после
// взаимного «Интересно», фото — только когда человек сам нажал «Показать моё фото».

import type { MatchResult, Reason } from './match.ts';
import { MATCH_MIN_RATINGS } from './match.ts';

export interface CardWork {
  workId: string;
  title: string;
  year: number | null;
  posterPath: string | null;
}

export interface CardSource {
  userId: string;
  phrase: string | null;
  about: string | null; // «о себе»
  birthYear: number | null;
  hideAge: boolean;
  district: string | null;
  hideDistrict: boolean;
  lookingFor: string[];
  favorites: CardWork[]; // список favorites4 по порядку; может быть пустым
  topRated: CardWork[]; // запасной вариант, если любимые не выбраны
  films: number; // разных фильмов в дневнике
  reviews: number;
  ratings: number[]; // 0,5…5, без скрытых записей
  rewatches: number; // записей-пересмотров
  entries: number; // всего записей
  rareWatched: number; // фильмов, которые у нас видели меньше RARE_RATERS человек
  recent: { title: string; rating: number | null; rewatch: boolean } | null;
  match: Pick<MatchResult, 'score' | 'reasons'> | null;
  wantCount: number;
}

export type VibeKind = 'strict' | 'generous' | 'arthouse' | 'rewatcher';

export interface Vibe {
  kind: VibeKind; // подпись — на клиенте: «строже 72% зрителей», «89% артхауса»…
  percent: number;
}

export interface DatingCard {
  userId: string;
  phrase: string | null;
  about: string | null;
  age: number | null;
  district: string | null;
  lookingFor: string[];
  favorites: CardWork[]; // до 4, клиент рисует постерами (posterPath из TMDB)
  stats: { films: number; reviews: number; mean: number | null };
  recent: CardSource['recent'];
  vibe: Vibe | null;
  compatibility: number | null; // 0…100
  reasons: Reason[];
  wantCount: number;
}

export const RARE_RATERS = 20;

// Насколько доля у человека выше обычной — так выбираем самую яркую черту.
const BASELINE: Record<VibeKind, number> = { strict: 0.15, generous: 0.2, arthouse: 0.2, rewatcher: 0.08 };
const MIN_SHARE: Record<VibeKind, number> = { strict: 0.25, generous: 0.3, arthouse: 0.3, rewatcher: 0.12 };

export function pickVibe(src: Pick<CardSource, 'ratings' | 'rewatches' | 'entries' | 'rareWatched' | 'films'>): Vibe | null {
  if (src.ratings.length < MATCH_MIN_RATINGS) return null;
  const n = src.ratings.length;
  const shares: Record<VibeKind, number> = {
    strict: src.ratings.filter((r) => r <= 2).length / n,
    generous: src.ratings.filter((r) => r >= 4.5).length / n,
    arthouse: src.films ? src.rareWatched / src.films : 0,
    rewatcher: src.entries ? src.rewatches / src.entries : 0,
  };
  let best: Vibe | null = null;
  let bestLift = 1;
  for (const kind of Object.keys(shares) as VibeKind[]) {
    const share = shares[kind];
    if (share < MIN_SHARE[kind]) continue;
    const lift = share / BASELINE[kind];
    if (lift > bestLift) {
      bestLift = lift;
      best = { kind, percent: Math.round(share * 100) };
    }
  }
  return best;
}

export function ageOf(birthYear: number | null, now: Date): number | null {
  return birthYear == null ? null : now.getUTCFullYear() - birthYear;
}

export function buildCard(src: CardSource, now: Date): DatingCard {
  const favorites = (src.favorites.length ? src.favorites : src.topRated).slice(0, 4);
  const mean = src.ratings.length ? Math.round((src.ratings.reduce((s, r) => s + r, 0) / src.ratings.length) * 10) / 10 : null;
  return {
    userId: src.userId,
    phrase: src.phrase,
    about: src.about,
    age: src.hideAge ? null : ageOf(src.birthYear, now),
    district: src.hideDistrict ? null : src.district,
    lookingFor: src.lookingFor,
    favorites,
    stats: { films: src.films, reviews: src.reviews, mean },
    recent: src.recent,
    vibe: pickVibe(src),
    compatibility: src.match ? Math.round(src.match.score * 100) : null,
    reasons: src.match?.reasons ?? [],
    wantCount: src.wantCount,
  };
}

// Первая строка чата после мэтча: «вы совпали, потому что оба поставили … ★★★★★».
export type ChatOpener =
  | { kind: 'both-loved'; workId: string }
  | { kind: 'same-event'; count: number }
  | { kind: 'both-want'; count: number }
  | { kind: 'similar-strictness' }
  | { kind: 'none' };

export function chatOpener(reasons: readonly Reason[]): ChatOpener {
  const r = reasons[0];
  if (!r) return { kind: 'none' };
  if (r.kind === 'both-loved') return { kind: 'both-loved', workId: r.workIds[0]! };
  return r;
}
