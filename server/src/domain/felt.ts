// Какой была книга: до трёх слов о настроении и одно о темпе. Без базы и сети.
// Жанров источники не дают, а эти слова человек ставит сам. В базе лежат коды, подписи у клиента.

export const MOODS = ['light', 'funny', 'touching', 'sad', 'dark', 'tense', 'clever', 'hopeful', 'strange'] as const;
export const PACES = ['fast', 'even', 'slow'] as const;
export type Mood = (typeof MOODS)[number];
export type Pace = (typeof PACES)[number];
export type Felt = Mood | Pace;
export const FELT = [...MOODS, ...PACES] as const;
export const MOODS_MAX = 3;
export const FELT_PEOPLE = 5; // чужие слова показываем от стольких человек, как и среднюю

const isPace = (x: string) => (PACES as readonly string[]).includes(x);

// Нажал слово: включить или выключить. Темп один, четвёртое настроение вытесняет первое
export function toggleFelt(now: readonly Felt[], x: Felt): Felt[] {
  if (now.includes(x)) return now.filter((y) => y !== x);
  if (isPace(x)) return [...now.filter((y) => !isPace(y)), x];
  const moods = now.filter((y) => !isPace(y));
  return [...moods.slice(moods.length >= MOODS_MAX ? 1 : 0), x, ...now.filter(isPace)];
}

export const feltOk = (l: readonly string[]) => new Set(l).size === l.length && l.filter(isPace).length <= 1 && l.filter((x) => !isPace(x)).length <= MOODS_MAX;
