// Первая фраза описания без названия фильма: в слепом выборе оно выдало бы ответ
const CHARS = 180;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function blindLine(overview: string | null, titles: string[]): string | null {
  if (!overview) return null;
  let s = overview.trim().replace(/\s+/g, ' ');
  // длинные раньше: «Чужой 3» не должен остаться как «… 3»
  for (const t of [...titles].filter((x) => x.trim().length > 1).sort((a, b) => b.length - a.length)) {
    s = s.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escape(t.trim())}(?![\\p{L}\\p{N}])`, 'giu'), '$1…');
  }
  const end = s.slice(40).search(/[.!?…](\s|$)/);
  if (end >= 0) s = s.slice(0, 40 + end + 1);
  if (s.length > CHARS) s = `${s.slice(0, CHARS).replace(/\s+\S*$/, '')}…`;
  return s;
}
