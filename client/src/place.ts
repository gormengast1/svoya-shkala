import { createContext, useContext, useState } from 'react';
import type { Route, Tab } from './nav.tsx';

// Где человек: вкладка, открытые экраны, отборы и сколько долистал. Лежит в адресе, чтобы
// перезагрузка вернула туда же. Хвост после # не трогаем: там подпись Telegram.

export type Bag = Record<string, string>; // отборы одного экрана
export interface Spot { key: number; route: Route; bag: Bag }

const TABS: readonly Tab[] = ['home', 'books', 'people', 'profile'];
export const tabBags: Record<Tab, Bag> = { home: {}, books: {}, people: {}, profile: {} };

let last = 0;
export const spot = (route: Route, bag: Bag = {}): Spot => ({ key: ++last, route, bag });

// Какие экраны можно открыть из адреса и что им нужно. Остальные держат в себе данные (файл, картинку,
// список фильмов): на них адрес обрывается, и откроется экран под ними
const ID = /^[\w-]{1,40}$/;
const HANDLE = /^[a-z][a-z0-9_]{2,19}$/;
const TEXT = /^[^\0]{0,200}$/;
const NUM = /^\d{1,9}$/;
const FLAG = /^true$/;
const RATE = /^[0-5](\.5)?$/;
const KIND = /^(film|series|book)$/;
const SHELF = /^(want|in_progress|paused|dropped|done)$/;
const SHOWS = /^(want|waiting|in_progress|paused|dropped|done)$/;
type Shape = Record<string, RegExp | [RegExp]>; // [ ] — можно без него
const SHAPES: Partial<Record<Route['name'], Shape>> = {
  film: { id: ID }, reader: { id: ID }, diary: { view: [/^days$/] }, shows: { status: SHOWS }, book: { id: ID }, library: { shelf: [SHELF] }, own: { title: TEXT }, search: { kind: KIND, into: [/^(want|in_progress)$/], q: [TEXT] }, author: { who: TEXT }, bookStats: {}, want: { short: [FLAG] }, cinema: {}, sessions: { id: ID }, hot: {}, time: {}, quiz: {}, notes: {},
  size: { size: NUM }, shelfAdd: { id: ID, title: TEXT }, pair: { code: [ID] }, splice: { code: ID }, spliceNew: {}, event: { id: ID }, eventForm: { id: [ID], club: [ID] }, club: { id: ID }, pollForm: { id: ID }, dateForm: {}, matches: {}, star: { id: NUM }, feed: {}, people: {}, person: { handle: HANDLE },
  personFilms: { handle: HANDLE, who: TEXT }, personReviews: { handle: HANDLE, who: TEXT }, follows: { handle: HANDLE, side: /^(followers|following)$/ },
  lists: { handle: [HANDLE], who: [TEXT] }, list: { id: ID }, listAdd: { id: ID, title: TEXT }, review: { id: ID }, notices: {}, open: {}, settings: {}, trash: {},
  recap: { year: /^\d{4}$/ }, import: {}, films: { rating: [RATE], liked: [FLAG], again: [FLAG], country: [/^[A-Z]{2}$/] }, countries: {}, reviews: {}, quick: { kind: [KIND] },
};

export function fits(r: unknown): r is Route {
  if (!r || typeof r !== 'object') return false;
  const { name, ...rest } = r as Record<string, unknown>;
  const shape = SHAPES[name as Route['name']];
  if (!shape || Object.keys(rest).some((k) => !Object.hasOwn(shape, k))) return false;
  return Object.entries(shape).every(([k, rule]) => {
    const v = rest[k];
    if (v === undefined) return Array.isArray(rule);
    // номера и года — числа, остальное — текст: подменённый тип уронил бы экран
    const re = Array.isArray(rule) ? rule[0] : rule;
    const type = re === NUM || re === RATE || k === 'year' ? 'number' : re === FLAG ? 'boolean' : 'string';
    return typeof v === type && re.test(String(v));
  });
}

const isBag = (b: unknown): b is Bag => !!b && typeof b === 'object' && !Array.isArray(b) && Object.values(b).every((v) => typeof v === 'string' && v.length <= 200);

export interface Lifted { kind: 'log' | 'page'; id: string } // лист поверх экрана

export function toSearch(tab: Tab, bag: Bag, stack: readonly Spot[], old = '', sheet: Lifted | null = null): string {
  const q = new URLSearchParams(old);
  for (const k of ['startapp', 'tgWebAppStartParam', 'tab', 'at', 'on', 'sheet']) q.delete(k);
  q.set('tab', tab);
  if (Object.keys(bag).length) q.set('on', JSON.stringify(bag));
  // выбранный файл в адрес не положить: после перезагрузки книга откроется из памяти телефона
  stack = stack.map((s) => (s.route.name === 'reader' ? { ...s, route: { name: 'reader', id: s.route.id } } : s));
  const cut = stack.findIndex((s) => !fits(s.route));
  const open = cut < 0 ? stack : stack.slice(0, cut);
  if (open.length) q.set('at', JSON.stringify(open.map((s) => (Object.keys(s.bag).length ? [s.route, s.bag] : [s.route]))));
  if (sheet) q.set('sheet', `${sheet.kind}.${sheet.id}`);
  return `?${q}`;
}

export function fromSearch(search: string): { tab: Tab; bag: Bag; stack: Spot[]; sheet: Lifted | null } | null {
  const q = new URLSearchParams(search);
  const was = q.get('tab') === 'diary'; // до 29 декабря дневник был вкладкой, теперь он в профиле
  const tab = was ? 'profile' : (q.get('tab') as Tab | null);
  if (!tab || !TABS.includes(tab)) return null;
  const json = (k: string): unknown => {
    try {
      return JSON.parse(q.get(k) ?? 'null');
    } catch {
      return null;
    }
  };
  const bag = json('on');
  const at = json('at');
  const stack: Spot[] = [];
  for (const x of Array.isArray(at) ? at : []) {
    if (!Array.isArray(x) || !fits(x[0])) break;
    stack.push(spot(x[0], isBag(x[1]) ? x[1] : {}));
  }
  if (was) stack.unshift(spot({ name: 'diary' }, isBag(bag) ? bag : {}));
  const [, kind, id] = /^(log|page)\.([\w-]{1,40})$/.exec(q.get('sheet') ?? '') ?? [];
  return { tab, bag: isBag(bag) && !was ? bag : {}, stack, sheet: id ? { kind: kind as Lifted['kind'], id } : null };
}

let now: { tab: Tab; stack: readonly Spot[]; sheet: Lifted | null } | null = null;
let timer: number | undefined;

// Свёрнутое приложение Telegram иногда выгружает и открывает заново с пустым адресом. Вернулся
// скоро: показываем то же место. Позже начинаем с главной, как и раньше
const LAST = 'kk.last';
const SOON = 30 * 60_000;
let who = '';
function keepLast() {
  if (!now || !who) return;
  try {
    localStorage.setItem(LAST, JSON.stringify({ who, at: Date.now(), search: toSearch(now.tab, tabBags[now.tab], now.stack, '', now.sheet) }));
  } catch {
    /* места нет: просто не вернём */
  }
}
document.addEventListener('visibilitychange', () => document.hidden && keepLast());
export function lastPlace(uid: string) {
  who = uid;
  try {
    const x = JSON.parse(localStorage.getItem(LAST) ?? 'null') as { who?: string; at?: number; search?: string } | null;
    const age = Date.now() - (x?.at ?? 0);
    return x?.who === uid && age >= 0 && age < SOON ? fromSearch(String(x.search)) : null;
  } catch {
    return null;
  }
}
// Safari даёт менять адрес сто раз за полминуты: ползунок и поиск упёрлись бы, поэтому пишем с паузой
function write() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (!now) return;
    keepLast();
    try {
      history.replaceState(history.state, '', toSearch(now.tab, tabBags[now.tab], now.stack, location.search, now.sheet) + location.hash);
    } catch {
      /* адрес менять не дают: просто не запомним */
    }
  }, 300);
}
export function remember(tab: Tab, stack: readonly Spot[], sheet: Lifted | null) {
  now = { tab, stack, sheet };
  write();
}

export const BagCtx = createContext<Bag>({});

// Отбор экрана, который переживает перезагрузку. Незнакомое значение из адреса — как будто его нет
export function useParam<T extends string>(name: string, first: T, known?: readonly string[]): [T, (v: T) => void] {
  const bag = useContext(BagCtx);
  const [v, setV] = useState<T>(() => (Object.hasOwn(bag, name) && (!known || known.includes(bag[name]!)) ? (bag[name] as T) : first));
  return [v, (next) => {
    if (next === first) delete bag[name];
    else bag[name] = next;
    setV(next);
    write();
  }];
}

// Сколько уже долистали: после перезагрузки показываем столько же
export function useShown(step: number): [number, (n: number) => void] {
  const [n, set] = useParam<string>('n', String(step));
  return [Math.min(1000, Math.max(step, Number(n) || step)), (x) => set(String(x))];
}
export function useShownMark() {
  const bag = useContext(BagCtx);
  return {
    was: Math.min(1000, Number(bag.n) || 0),
    put(n: number, first: number) {
      if (n > first) bag.n = String(n);
      else delete bag.n;
      write();
    },
  };
}
