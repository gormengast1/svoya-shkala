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
  directors?: string[] | null;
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

// Для «Хочу» и подбора по времени
export interface TimedFilm extends WorkLite {
  runtime: number | null;
  directors: string[] | null;
}

export interface SearchResult {
  local: (WorkLite & { kind: string; directors?: string[] | null })[];
  external: TmdbLite[];
}

// Фильм из TMDB, которого может ещё не быть в нашем каталоге
export interface TmdbLite {
  tmdbId: number;
  title: string;
  year: number | null;
  poster: string | null;
}

export interface MyFilm extends WorkLite {
  rating: number | null;
  liked: boolean;
  runtime?: number | null;
  directors?: string[] | null;
}

export type FilmSort = 'recent' | 'rating' | 'year' | 'title' | 'views' | 'runtime';
export interface FilmQuery {
  sort: FilmSort;
  rating?: number;
  liked?: boolean;
  again?: boolean; // смотрел два раза и больше
  min?: number; // оценка не ниже
  maxMin?: number; // не длиннее, минут
  limit?: number;
}

export interface MyReview extends MyFilm {
  workId: string; // id — это запись
  watchedOn: string | null;
  body: string;
  spoiler: boolean;
}

export interface MyProfile {
  favorites: WorkLite[];
  counts: { films: number; diary: number; liked: number; reviews: number; want: number };
  years: { year: number; n: number }[]; // записи дневника по годам, новые сверху
}

export interface HistoryItem {
  id: string;
  watchedOn: string | null;
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  review: string | null;
  spoiler: boolean;
}

export type EntryPatch = Partial<Pick<HistoryItem, 'watchedOn' | 'rating' | 'liked'>>;

export interface WorkCard {
  work: {
    id: string;
    originalTitle: string;
    year: number | null;
    runtimeMin: number | null;
    posterPath: string | null;
    backdropPath?: string | null;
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
  watchedOn: string | null; // null — смотрел, не помню когда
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
  byWeekday: number[]; // с понедельника
  streak: { days: number; to: string } | null;
  gap: number;
  oldest: { workId: string; title: string; year: number } | null;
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
  diary(q: { year?: number; limit: number }): Promise<Diary>;
  search(q: string): Promise<SearchResult>;
  addTmdb(tmdbId: number): Promise<{ id: string }>;
  work(id: string): Promise<WorkCard>;
  peers(id: string): Promise<WorkLite[][]>; // «Наравне с…»: ряд на каждый шаг шкалы
  patchEntry(id: string, p: EntryPatch): Promise<void>;
  createEntry(e: NewEntry, show: { title: string; poster: string | null }): Promise<EntryResult>;
  pendingDiary(): DiaryItem[]; // записи, которые ждут сети
  retryPending(clientId: string): void;
  deleteEntry(id: string): Promise<void>;
  want(): Promise<{ items: TimedFilm[] }>;
  setWant(workId: string, on: boolean): Promise<void>;
  popular(): Promise<{ items: TmdbLite[] }>;
  profile(): Promise<MyProfile>;
  setFavorites(ids: string[]): Promise<void>;
  films(q: FilmQuery, offset: number): Promise<{ items: MyFilm[]; total: number; next: number | null }>;
  reviews(offset: number): Promise<{ items: MyReview[]; next: number | null }>;
  scale(): Promise<Scale>;
  recap(year: number): Promise<Recap>;
  importFile(file: File): Promise<{ id: string; total: number }>;
  exportData(): Promise<void>; // файл придёт в бот
  deleteMe(): Promise<void>;
  sendFault(f: { crash: boolean; screen: string; message: string; stack: string | null; version: string }): Promise<void>;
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
