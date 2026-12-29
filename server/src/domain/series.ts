// Правила сериалов без базы: какая серия следующая, сколько осталось, что стало со статусом.

export interface Episode {
  id: string;
  season: number;
  number: number;
  airDate: string | null;
  runtime: number | null;
  seen: boolean;
}
export type SeriesStatus = 'want' | 'waiting' | 'in_progress' | 'paused' | 'dropped' | 'done';

// Дата неизвестна: серию ещё не объявили. Отметить её нельзя
export const isAired = (e: Pick<Episode, 'airDate'>, today: string) => e.airDate != null && e.airDate <= today;

export const inOrder = <T extends Pick<Episode, 'season' | 'number'>>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => a.season - b.season || a.number - b.number);

// Следующая после последней отмеченной. Пропущенное в середине не навязываем:
// его берём, только когда впереди вышедшего нет
export function nextEpisode<T extends Episode>(list: readonly T[], today: string): T | null {
  const all = inOrder(list);
  const last = all.map((e) => e.seen).lastIndexOf(true);
  const open = (e: T) => !e.seen && isAired(e, today);
  return all.slice(last + 1).find(open) ?? all.find(open) ?? null;
}

// Чего ждём: ближайшая серия с будущей датой
export const upcoming = <T extends Episode>(list: readonly T[], today: string): T | null =>
  list.filter((e) => e.airDate != null && e.airDate > today).sort((a, b) => a.airDate!.localeCompare(b.airDate!) || a.season - b.season || a.number - b.number)[0] ?? null;

export function left(list: readonly Episode[], today: string, usual: number | null) {
  const open = list.filter((e) => !e.seen && isAired(e, today));
  const known = list.flatMap((e) => e.runtime ?? []);
  const typical = known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : usual;
  const minutes = open.reduce((sum, e) => sum + (e.runtime ?? typical ?? 0), 0);
  return { episodes: open.length, minutes: typical ? minutes : null };
}

// Статус после отметки. Отмечаешь серии: снова смотришь. Всё вышедшее посмотрел: ждёшь или досмотрел.
// Снял все отметки: остаётся «Хочу», если оно было, иначе сериала на полке нет
export function statusAfter(before: SeriesStatus | null, list: readonly Episode[], ended: boolean, today: string): SeriesStatus | null {
  if (!list.some((e) => e.seen)) return before === 'want' ? 'want' : null;
  if (list.some((e) => !e.seen && isAired(e, today))) return 'in_progress';
  return ended && !upcoming(list, today) ? 'done' : 'waiting';
}

// Ждал новый сезон, и он вышел: сериал снова в «Дальше смотреть», отдельной задачи для этого нет
export const statusNow = (status: SeriesStatus | null, list: readonly Episode[], today: string): SeriesStatus | null =>
  status === 'waiting' && list.some((e) => !e.seen && isAired(e, today)) ? 'in_progress' : status;
