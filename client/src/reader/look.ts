// Как выглядит текст в читалке. Настройки одни на все книги и живут в этом телефоне.

export type Paper = 'auto' | 'light' | 'soft' | 'dark' | 'black';
export type Font = 'lora' | 'inter' | 'book';
export type Lines = 'tight' | 'normal' | 'loose';
export type Edges = 'thin' | 'normal' | 'wide';
export interface Prefs { size: number; paper: Paper; font: Font; lines: Lines; edges: Edges }

export const SIZE = { min: 14, max: 32, step: 2 };
export const LINES: Record<Lines, number> = { tight: 1.3, normal: 1.5, loose: 1.8 };
export const EDGES: Record<Edges, string> = { thin: '5%', normal: '10%', wide: '18%' };
export const USUAL: Prefs = { size: 18, paper: 'auto', font: 'lora', lines: 'normal', edges: 'normal' };
const KNOWN = { paper: ['auto', 'light', 'soft', 'dark', 'black'], font: ['lora', 'inter', 'book'], lines: Object.keys(LINES), edges: Object.keys(EDGES) };
const KEY = 'kk.look';

export const fitSize = (n: number) => Math.min(SIZE.max, Math.max(SIZE.min, Math.round(n / SIZE.step) * SIZE.step));

// Незнакомое значение (старая версия, испорченная запись) — как будто его нет
export function readPrefs(text: string | null): Prefs {
  let x: Record<string, unknown> = {};
  try {
    x = (JSON.parse(text ?? '{}') as Record<string, unknown> | null) ?? {};
  } catch {
    /* испорчено: берём обычные */
  }
  const out = { ...USUAL, size: typeof x.size === 'number' && Number.isFinite(x.size) ? fitSize(x.size) : USUAL.size };
  for (const k of ['paper', 'font', 'lines', 'edges'] as const) if (KNOWN[k].includes(x[k] as string)) Object.assign(out, { [k]: x[k] });
  return out;
}
export const getPrefs = () => readPrefs(localStorage.getItem(KEY));
export function setPrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* места нет: до закрытия книги всё равно действует */
  }
}
