// Выбор вдвоём: что оба хотят посмотреть.
export const PAIR_HOURS = 24;
export const PAIR_CODE = /^[\w-]{22}$/;
export const PAIR_FILMS = 60;

// Порядок у обоих один и свой у каждой ссылки: зависит от кода, а не от того, кто смотрит
export function pairOrder(code: string, ids: readonly string[]): string[] {
  const weight = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  return [...ids].sort((a, b) => weight(code + a) - weight(code + b) || a.localeCompare(b));
}
