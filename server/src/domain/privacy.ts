// Кто что видит. Одна функция на все запросы: что скрыто, то не уходит в ответ.

export type Visibility = 'all' | 'followers' | 'me';
export type Section =
  | 'diary'
  | 'ratings'
  | 'reviews'
  | 'lists'
  | 'want'
  | 'progress'
  | 'recap'
  | 'going'; // «иду» на показ

export type PrivacySettings = Record<Section, Visibility>;

export const DEFAULT_PRIVACY: PrivacySettings = {
  diary: 'all',
  ratings: 'all',
  reviews: 'all',
  lists: 'all',
  want: 'all',
  progress: 'all',
  recap: 'all',
  going: 'followers',
};

export interface Relation {
  viewerId: string | null; // null — человек без аккаунта (ссылка из истории)
  ownerId: string;
  viewerFollowsOwner: boolean;
  blocked: boolean; // блок в любую сторону
}

export function canSee(rel: Relation, settings: PrivacySettings, section: Section): boolean {
  if (rel.viewerId === rel.ownerId) return true;
  if (rel.blocked) return false;
  const v = settings[section];
  if (v === 'all') return true;
  if (v === 'followers') return rel.viewerId != null && rel.viewerFollowsOwner;
  return false;
}

// «Кто идёт на показ»: до своего «иду» — только число,
// анкеты — только тем, кто сам идёт на этот же показ.
export function eventAttendeesView(viewerGoing: boolean): 'count-only' | 'profiles' {
  return viewerGoing ? 'profiles' : 'count-only';
}

// Знакомства: что видно на каждой стадии.
export type DatingStage = 'card' | 'mutual' | 'photo-shared';
export interface DatingFieldsVisible {
  name: boolean;
  photo: boolean;
  age: boolean;
  district: boolean;
}

export function datingVisible(
  stage: DatingStage,
  hidden: { age: boolean; district: boolean },
): DatingFieldsVisible {
  return {
    name: stage !== 'card',
    // фото открывает сам человек кнопкой «Показать моё фото» после взаимного «Интересно»
    photo: stage === 'photo-shared',
    age: !hidden.age,
    district: !hidden.district,
  };
}
