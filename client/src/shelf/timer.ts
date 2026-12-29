import { useEffect, useState, useSyncExternalStore } from 'react';

// Секундомер чтения. Живёт в телефоне: приложение закрыли, а время идёт дальше.
// У каждой книги своё: начал другую — первая ждёт на паузе, её минуты не пропадают.

const KEY = 'kk.timer';
export const MOST = 720; // минут за раз принимает сервер
export interface Run { from: number | null; was: number } // from — с какого мига идёт, was — накоплено, мс
export type Runs = Record<string, Run>;

export const elapsed = (r: Run, now: number) => r.was + (r.from == null ? 0 : Math.max(0, now - r.from));
export const minutesOf = (ms: number) => Math.min(MOST, Math.max(1, Math.round(ms / 60_000)));
export const paused = (r: Run, now: number): Run => ({ from: null, was: elapsed(r, now) });
export const begun = (all: Runs, id: string, now: number): Runs => ({
  ...Object.fromEntries(Object.entries(all).map(([k, r]) => [k, paused(r, now)])),
  [id]: { from: now, was: all[id] ? elapsed(all[id], now) : 0 },
});
// «7:05», «1:02:09»
export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export function read(text: string | null): Runs {
  try {
    const all = JSON.parse(text ?? '{}') as Runs;
    return Object.fromEntries(Object.entries(all).filter(([, r]) => r && Number.isFinite(r.was) && (r.from === null || Number.isFinite(r.from))));
  } catch {
    return {};
  }
}

let runs: Runs | null = null;
const subs = new Set<() => void>();
const now = () => (runs ??= read(localStorage.getItem(KEY)));
function put(next: Runs) {
  runs = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* места нет: посчитаем, пока приложение открыто */
  }
  for (const s of subs) s();
}
export const timer = {
  of: (id: string): Run | undefined => now()[id],
  start: (id: string) => put(begun(now(), id, Date.now())),
  pause: (id: string) => now()[id] && put({ ...now(), [id]: paused(now()[id]!, Date.now()) }),
  set: (id: string, r: Run) => put({ ...now(), [id]: r }),
  drop: (id: string) => {
    const { [id]: _, ...rest } = now();
    put(rest);
  },
};

export function useTimer(id: string): { run: Run | undefined; ms: number } {
  const all = useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), now);
  const run = all[id];
  const [, tick] = useState(0);
  const going = run?.from != null;
  useEffect(() => {
    if (!going) return;
    const t = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, [going]);
  return { run, ms: run ? elapsed(run, Date.now()) : 0 };
}
