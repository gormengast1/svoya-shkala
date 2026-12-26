// Ответы сервера (server/src/api). Демо-режим отдаёт то же самое.

export interface ScaleState {
  ready: boolean;
  total: number;
  ratingsLeft?: number;
  distinctLeft?: number;
}

export interface Me {
  id: string;
  name: string;
  lang: string;
}

export interface DiaryItem {
  id: string;
  workId: string;
  title: string;
  year: number | null;
  poster: string | null;
  watchedOn: string | null;
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  hasReview: boolean;
  createdAt: string;
  pending?: boolean; // ждёт сети
  refused?: string; // сервер отказал: причина для человека
}

export interface Diary {
  items: DiaryItem[];
  total: number;
  next: number | null;
}

export interface WorkLite {
  id: string;
  title: string;
  year: number | null;
  poster: string | null;
}

export interface SearchResult {
  local: (WorkLite & { kind: string })[];
  external: { tmdbId: number; title: string; year: number | null }[];
}

export interface HistoryItem {
  id: string;
  watchedOn: string | null;
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
}

export type EntryPatch = Partial<Pick<HistoryItem, 'watchedOn' | 'rating' | 'liked'>>;

export interface WorkCard {
  work: {
    id: string;
    originalTitle: string;
    year: number | null;
    runtimeMin: number | null;
    posterPath: string | null;
    genres: string[] | null;
    countries: string[] | null;
    directors: string[] | null;
    tmdbId: number | null;
  };
  title: string;
  overview: string | null;
  overviewByAi?: boolean;
  want: boolean;
  my: {
    rating: number | null;
    percentile: number | null;
    label: string | null;
    scale: number[]; // 10 счётчиков; готова ли шкала, решает scaleState
    ratedEntry: string | null; // запись, чья оценка сейчас действует
    liked: boolean;
    history: HistoryItem[];
  };
  community: { average: number | null; watchers: number };
  more: (WorkLite & { rating: number | null })[]; // ещё у того же режиссёра
  attribution: string | null;
}

export interface NewEntry {
  workId: string;
  watchedOn: string;
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  review?: { body: string; spoiler: boolean };
  clientId: string;
}

export interface EntryResult {
  id: string | null; // null — запись ждёт сети
  queued?: boolean;
  percentile: number | null;
  label: string | null;
  scale: ScaleState | null;
}

export interface Scale {
  counts: number[];
  state: ScaleState;
  mean: number | null;
}

export interface Recap {
  year: number;
  films: number;
  entries: number;
  rewatches: number;
  inCinema: number;
  hours: number;
  average: number | null;
  byMonth: number[];
  topRated: { workId: string; title: string; poster: string | null; rating: number }[];
  genres: { name: string; n: number }[];
  countries: { code: string; n: number }[];
  busiestDay: { date: string; n: number } | null;
}

export interface ImportStatus {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  total: number;
  matched: number;
  notFound: { id: string; title: string; year: number | null }[];
}

export interface Api {
  readonly demo: boolean;
  login(): Promise<{ me: Me; startParam: string | null }>;
  diary(offset?: number): Promise<Diary>;
  search(q: string): Promise<SearchResult>;
  addTmdb(tmdbId: number): Promise<{ id: string }>;
  work(id: string): Promise<WorkCard>;
  peers(id: string): Promise<WorkLite[][]>; // «Наравне с…»: ряд на каждый шаг шкалы
  patchEntry(id: string, p: EntryPatch): Promise<void>;
  createEntry(e: NewEntry, show: { title: string; poster: string | null }): Promise<EntryResult>;
  pendingDiary(): DiaryItem[]; // записи, которые ждут сети
  retryPending(clientId: string): void;
  deleteEntry(id: string): Promise<void>;
  want(): Promise<{ items: WorkLite[] }>;
  setWant(workId: string, on: boolean): Promise<void>;
  scale(): Promise<Scale>;
  recap(year: number): Promise<Recap>;
  importFile(file: File): Promise<{ id: string; total: number }>;
  importStatus(id: string): Promise<ImportStatus>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
