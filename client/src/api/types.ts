import type { ShownFilm } from '@domain/cinema.ts';
import type { Goal } from '@domain/goal.ts';
import type { SeriesStatus } from '@domain/series.ts';
import type { FilmFacts, Job, PersonFacts, TmdbFilm } from '@domain/filmFacts.ts';
import type { BookYear } from '@domain/bookYear.ts';
import type { Felt } from '@domain/felt.ts';
import type { Recap as FilmYear } from '@domain/recap.ts';
// Ответы сервера (server/src/api). Демо-режим отдаёт то же самое.

import type { Lang } from '../i18n.ts';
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
  opened?: boolean; // профиль видят другие
  reader?: boolean; // читалка включена для этого человека, решает сервер
}

// ── Сериалы ──
export type SeriesShelf = SeriesStatus;
export type { SeriesStatus };
export interface EpisodeLite { id: string; season: number; number: number; title: string | null; airDate: string | null }
export interface MySeries extends WorkLite {
  status: SeriesStatus; rating: number | null; at: string;
  next: EpisodeLite | null; soon: EpisodeLite | null; // что смотреть и что выйдет
  seen: number; aired: number; left: { episodes: number; minutes: number | null };
}
export interface EpisodeRow { id: string; number: number; title: string | null; airDate: string | null; runtime: number | null; aired: boolean; seen: boolean; on: string | null; rating: number | null }
export interface Season { number: number; rating: number | null; episodes: EpisodeRow[] }
export interface Episodes { status: SeriesStatus | null; ended: boolean; next: string | null; soon: string | null; left: { episodes: number; minutes: number | null }; seasons: Season[] }
export interface MarkEpisodes { mark?: { id: string; on: string | null; rating?: number | null }[]; clear?: string[]; status?: SeriesStatus | null }
export interface SeriesDay { on: string; workId: string; title: string; year: number | null; poster: string | null; n: number; first: [number, number]; last: [number, number] }
export interface SeriesApi {
  popular(): Promise<{ items: TmdbLite[] }>;
  mine(): Promise<{ items: MySeries[] }>;
  of(id: string): Promise<Episodes>;
  mark(id: string, m: MarkEpisodes): Promise<{ undo: MarkEpisodes; series: Episodes }>;
  status(id: string, s: SeriesStatus | null): Promise<Episodes>;
  rate(id: string, episode: string, rating: number | null): Promise<void>;
  rateSeason(id: string, season: number, rating: number | null): Promise<void>;
  days(year: number): Promise<{ items: SeriesDay[] }>;
}

export interface DiaryItem {
  episodes?: string; // серии за день: «1 сезон, серии 2–5». Это не запись, а отметки
  id: string;
  workId: string;
  kind?: string; // нет — фильм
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
  genres?: string[] | null;
}

// Выбор вдвоём: до согласия второго видно только имя того, кто позвал
export type Pair =
  | { state: 'waiting' | 'invited'; name: string }
  | { state: 'ready'; name: string; total: number; films: TimedFilm[] };

// Фильм из TMDB и видел ли его ты
export type Seen = TmdbFilm & { seen: boolean; rating: number | null };
export type Facts = Omit<FilmFacts, 'similar' | 'collection'> & { similar: Seen[]; collection: { id: number; name: string; films: Seen[] } | null };
export interface AdaptedBook { id: string | null; refs: BookRefs | null; title: string; author: string; year: number | null; poster: string | null; status: Shelf | null; rating: number | null }
export interface Adapted { books: AdaptedBook[]; films: Seen[] }
export type Star = Omit<PersonFacts, 'jobs'> & { jobs: { job: Job | 'cast'; films: (Seen & { role: string | null })[] }[] };

// ── Люди ──
export interface Who { handle: string; name: string; photo: string | null }
export interface Social { handle: string | null; name: string; bio: string | null; photo: string | null; hasPhoto: boolean; showPhoto: boolean; open: boolean; muted: boolean; notify: boolean; remind: boolean; followers: number; following: number; unseen: number; people: boolean; events: boolean; turns: number; dating: boolean } // turns — где ждут твоего хода, dating — открыты ли знакомства
export interface Listed extends Who { films: number; follow: boolean; common?: number; mine?: boolean }
export interface PageReview { id: string; body: string; spoiler: boolean; likes: number; comments: number; liked: boolean; removed: boolean }
export interface Card {
  id: string; workId: string; kind: string; title: string; year: number | null; poster: string | null; directors: string[] | null;
  who: Who; mine: boolean; watchedOn: string | null; at: string; rating: number | null; liked: boolean; rewatch: boolean; review: PageReview | null;
}
export interface PersonPage extends Who {
  bio: string | null; mine: boolean; films: number; year: number; reviews: number; lists: number; followers: number; following: number; follow: boolean; back: boolean;
  favorites: WorkLite[]; scale: number[];
  match: { common: number; need: number; percent: number | null; loved: WorkLite[]; dispute: (WorkLite & { mine: number; theirs: number }) | null } | null;
}
export interface Comment { id: string; body: string; at: string; mine: boolean; who: Who }
export interface Notice { kind: 'follow' | 'like' | 'comment'; at: string; seen: boolean; reviewId: string | null; title: string | null; body: string | null; follow: boolean; who: Who }
export type ReportOf = { type: 'user' | 'review' | 'comment' | 'list'; id: string };
export type Reason = 'spam' | 'rude' | 'spoiler' | 'other';
interface Paged<T> { items: T[]; next: number | null }
export interface PeopleApi {
  me(): Promise<Social>;
  save(p: Partial<Pick<Social, 'name' | 'showPhoto' | 'open' | 'notify' | 'remind' | 'people' | 'events'>> & { handle?: string; bio?: string }): Promise<Social>;
  link(): Promise<{ link: string }>;
  find(q: string): Promise<{ items: Listed[] }>;
  page(handle: string): Promise<PersonPage>;
  diary(handle: string, offset: number): Promise<Paged<Card>>;
  reviews(handle: string, offset: number): Promise<Paged<Card>>;
  films(handle: string, offset: number): Promise<Paged<MyFilm>>;
  side(handle: string, side: 'followers' | 'following', offset: number): Promise<Paged<Listed>>;
  follow(handle: string, on: boolean): Promise<void>;
  block(handle: string): Promise<void>;
  unblock(handle: string): Promise<void>;
  blocked(): Promise<{ items: { handle: string; name: string }[] }>;
  feed(offset: number): Promise<Paged<Card>>;
  ofWork(id: string): Promise<{ friends: Card[]; reviews: Card[]; lists: ListLite[] }>;
  lists(handle: string): Promise<{ items: ListLite[] }>;
  review(id: string): Promise<{ card: Card; comments: Comment[] }>;
  like(id: string, on: boolean): Promise<void>;
  comment(id: string, body: string): Promise<void>;
  dropComment(id: string): Promise<Gone>;
  notices(): Promise<{ items: Notice[] }>;
  seen(): Promise<void>;
  report(what: ReportOf, reason: Reason): Promise<void>;
}

// ── Киноквиз дня ── ответ и оценки приходят только после того, как человек ответил
export interface QuizOption { text: string; year?: number | null; poster?: string | null; tmdbId?: number; rating?: number | null }
export interface QuizQuestion { kind: 'still' | 'director' | 'higher'; image?: string; film: TmdbLite | null; options: QuizOption[]; pick?: number; right?: number }
export interface QuizDay { day: string; total: number; done: boolean; score: number; mean: number | null; questions: QuizQuestion[] }
export interface QuizApi {
  get(): Promise<QuizDay>;
  answer(day: string, n: number, pick: number): Promise<QuizDay>;
  link(): Promise<{ link: string }>;
}

// ── Цитаты и заметки ──
export interface BookNote { id: string; workId: string; quote: boolean; page: number | null; body: string; on: string; title: string; directors: string[] | null; poster: string | null }
export interface NotesApi {
  all(offset: number): Promise<{ items: BookNote[]; next: number | null }>;
  of(workId: string): Promise<{ items: BookNote[] }>;
  put(id: string, n: Pick<BookNote, 'workId' | 'quote' | 'page' | 'body'>): Promise<void>; // новая, правка и возврат
  remove(id: string): Promise<Gone>;
}

// ── Недавно удалённое ── trash — номер, по которому вернуть
export interface Gone { trash: string | null }
export interface TrashItem { id: string; kind: 'entry' | 'review' | 'note' | 'book' | 'comment' | 'list' | 'shelf'; title: string; workKind: string | null; text: string | null; on: string | null; at: string }
export interface TrashApi {
  all(offset: number): Promise<{ items: TrashItem[]; next: number | null }>;
  restore(id: string): Promise<void>;
  clear(): Promise<void>; // насовсем
}

// ── Списки ──
export interface ListLite { id: string; title: string; ranked: boolean; hidden: boolean; shelf: boolean; count: number; posters: (string | null)[]; has?: boolean; handle: string | null; name: string }
export type ListItem = WorkLite & { kind: string; directors: string[] | null; note: string | null; seen: boolean; rating: number | null };
export interface ListPage { id: string; title: string; note: string | null; ranked: boolean; hidden: boolean; shelf: boolean; removed: boolean; mine: boolean; who: Who; items: ListItem[] }
export type ListForm = { title: string; note: string; ranked: boolean; hidden: boolean };
export interface ListsApi {
  mine(workId?: string): Promise<{ items: ListLite[] }>;
  get(id: string): Promise<ListPage>;
  create(f: ListForm & { shelf?: boolean }, workId?: string): Promise<{ id: string }>;
  edit(id: string, f: ListForm): Promise<void>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  put(id: string, workId: string, on: boolean): Promise<void>;
  order(id: string, ids: string[], removed: string[]): Promise<void>;
  link(id: string): Promise<{ link: string }>;
}

export interface SearchResult {
  local: (WorkLite & { kind: string; tmdbId?: number | null; directors?: string[] | null })[];
  external: TmdbLite[];
}

// Фильм из TMDB, которого может ещё не быть в нашем каталоге
// Что идёт в кино сегодня. updating — сервер ещё собирает расписание
export type AfishaFilm = ShownFilm & { want: boolean; seen: boolean };
export interface AfishaDay { day: string; at: string | null; films: AfishaFilm[]; updating: boolean }
// Рейтинги книг. refs пустой, если книги не нашлось в базах
export interface HotShown { title: string; author: string; place: number; refs: BookRefs | null; poster: string | null }
export interface HotShelf { id: string; name: string; basis: string; url: string; ad?: boolean; books: HotShown[] }

export interface TmdbLite {
  tmdbId: number;
  title: string;
  year: number | null;
  poster: string | null;
}

// Номера одной книги в Google Books, Open Library и FantLab
export interface BookRefs {
  google?: string;
  openlibrary?: string;
  fantlab?: number;
}
// Книга из чужих баз, которой может ещё не быть в нашем каталоге
export interface BookHit {
  refs: BookRefs;
  title: string;
  authors: string[];
  year: number | null;
  pages: number | null;
  poster: string | null;
}
export type Shelf = 'want' | 'in_progress' | 'paused' | 'dropped' | 'done';
export interface MyBook extends WorkLite {
  directors: string[] | null; // авторы
  status: Shelf;
  page: number;
  pages: number | null;
  rating: number | null;
  liked: boolean;
  dones?: string[]; // дни, когда дочитывал
  began?: string | null; // с какого дня отмечает страницы в этом чтении
  spine?: [string, string] | null; // цвета корешка из обложки
  felt?: Felt[] | null; // какой она была
  next?: boolean; // поставлена первой в «Дальше»
}
export interface Reading {
  status: Shelf | null;
  page: number;
  pages: number | null;
  ownCover: boolean;
  week: number[]; // страниц за каждый из последних семи дней, сегодня последний
  days?: { day: string; pages: number; minutes: number | null }[]; // журнал, новые сверху
  felt?: Felt[] | null;
  said?: Felt[]; // что чаще говорят другие, от пяти человек
  next?: boolean;
  speed?: number | null; // минут на страницу, если засекал время
}

export interface MyFilm extends WorkLite {
  rating: number | null;
  liked: boolean;
  runtime?: number | null;
  directors?: string[] | null;
}

export type FilmSort = 'recent' | 'rating' | 'year' | 'title' | 'views' | 'runtime';
// ── Склейка ── фильмы по очереди, у соседних общий человек
export type SpliceJob = 'cast' | 'director' | 'writer' | 'camera' | 'music';
export interface SpliceMove extends TmdbLite { mine: boolean; seen: boolean; via: { name: string; job: SpliceJob; times: number } | null }
export interface SpliceGame {
  code: string; state: 'waiting' | 'invited' | 'playing' | 'done'; name: string | null; myTurn: boolean; until: string; closed: 'end' | 'quiet' | null;
  hint: boolean; hinted: TmdbLite[] | null; link: string | null; moves: SpliceMove[]; uses: number;
}
export interface SpliceLite { code: string; state: 'waiting' | 'playing' | 'done'; name: string | null; turn: boolean; n: number; at: string; last: TmdbLite }
export interface SplicesApi {
  mine(): Promise<{ items: SpliceLite[] }>;
  rivals(): Promise<{ items: Who[] }>;
  start(film: number, handle?: string): Promise<SpliceGame>;
  get(code: string): Promise<SpliceGame>;
  join(code: string): Promise<SpliceGame>;
  move(code: string, film: number): Promise<SpliceGame>;
  hint(code: string): Promise<SpliceGame>;
  end(code: string): Promise<void>;
}

// ── Показы ──
export type Rsvp = 'want' | 'going' | 'attended' | 'missed';
export interface EventLite {
  id: string; title: string; place: string; startsAt: string; price: string | null; url: string | null; note: string | null; status: string;
  workId: string | null; film: string | null; year: number | null; poster: string | null; clubId: string | null; club: string | null;
  my: Rsvp | null; going: number; want: number; mine: boolean;
}
export interface EventForm { title: string; workId: string | null; clubId: string | null; place: string; startsAt: string; price: string; url: string | null; note: string }
export interface EventsApi {
  all(): Promise<{ items: EventLite[]; ask: EventLite[] }>;
  get(id: string): Promise<EventLite & { people: Who[] }>;
  rsvp(id: string, status: Rsvp | null): Promise<EventLite>;
  create(f: EventForm): Promise<EventLite>;
  edit(id: string, f: EventForm): Promise<EventLite>;
  cancel(id: string): Promise<void>;
  organizer(): Promise<{ can: boolean; asked: 'pending' | 'approved' | 'rejected' | null }>;
  askOrganizer(about: string): Promise<void>;
}

// ── Клубы ──
export interface ClubLite { id: string; name: string; about: string | null; chatUrl: string | null; members: number; joined: boolean; mine: boolean; next: string | null; poster: string | null }
export interface Poll { id: string; endsAt: string; over: boolean; my: string | null; total: number; options: (WorkLite & { n: number | null })[] } // n пуст, пока не проголосовал
export interface ClubPage extends ClubLite { people: Who[]; events: EventLite[]; past: (EventLite & { mean: number | null })[]; poll: Poll | null }
export interface ClubForm { name: string; about: string; chatUrl: string }
export interface ClubsApi {
  all(): Promise<{ items: ClubLite[] }>;
  get(id: string): Promise<ClubPage>;
  create(f: ClubForm): Promise<{ id: string }>;
  edit(id: string, f: ClubForm): Promise<void>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  join(id: string, on: boolean): Promise<void>;
  poll(id: string, works: string[], days: number): Promise<void>;
  vote(poll: string, workId: string | null): Promise<Poll>;
  closePoll(poll: string): Promise<void>;
}

// ── Знакомства 18+ ──
export type Goal18 = 'friends' | 'book-club' | 'relationship' | 'talk';
export interface DateForm { lookingFor: Goal18[]; phrase: string | null; birthYear: number | null; district: string | null; hideAge: boolean; hideDistrict: boolean; onlySameEvent: boolean; paused: boolean }
export interface DateEvent { id: string; title: string; startsAt: string; place: string }
export interface DateCard {
  id: string; common: number; match: number; scale: number[]; mine: number[]; loved: WorkLite[]; phrase: string | null; lookingFor: Goal18[]; age: number | null; district: string | null; event: DateEvent | null;
}
export interface DateMatch { id: string; name: string; handle: string | null; photo: string | null; telegram: string | null; gavePhoto: boolean; gaveTelegram: boolean; phrase: string | null; event: DateEvent | null }
export interface DatingApi {
  me(): Promise<{ need: number; status: 'none' | 'pending' | 'rejected' | 'on' | 'paused'; left: number; profile: DateForm | null }>;
  save(f: DateForm): Promise<void>;
  leave(): Promise<void>;
  cards(): Promise<{ items: DateCard[]; left: number }>;
  answer(id: string, interested: boolean): Promise<{ mutual: boolean }>;
  undo(id: string): Promise<void>;
  matches(): Promise<{ items: DateMatch[] }>;
  share(id: string, p: { photo?: boolean; telegram?: boolean }): Promise<void>;
  part(id: string): Promise<void>;
  report(id: string, reason: 'rude' | 'spam' | 'other' | null): Promise<void>; // null — только заблокировать
}

export interface FilmQuery {
  sort: FilmSort;
  rating?: number;
  liked?: boolean;
  again?: boolean; // смотрел два раза и больше
  min?: number; // оценка не ниже
  maxMin?: number; // не длиннее, минут
  country?: string; // код страны
  limit?: number;
}
export interface Countries { items: { code: string; n: number }[]; unknown: number }

export interface MyReview extends MyFilm {
  workId: string; // id — это запись
  kind?: string;
  watchedOn: string | null;
  body: string;
  spoiler: boolean;
}

export interface MyProfile {
  favorites: WorkLite[];
  counts: { series?: number; films: number; books: number; diary: number; liked: number; reviews: number; want: number };
  years: { year: number; n: number; books: number }[]; // по годам, новые сверху: разные фильмы (как в итогах) и прочитанные книги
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
  reviewId?: string | null;
  hidden?: boolean; // видит только хозяин
}

export type EntryPatch = Partial<Pick<HistoryItem, 'watchedOn' | 'rating' | 'liked' | 'hidden'>>;

export interface WorkCard {
  work: {
    id: string;
    kind?: string; // нет — фильм
    originalTitle: string;
    year: number | null;
    runtimeMin: number | null;
    posterPath: string | null;
    backdropPath?: string | null;
    genres: string[] | null;
    countries: string[] | null;
    directors: string[] | null;
    tmdbId: number | null;
    vote?: number | null; // средняя в TMDB, 0…10
    votes?: number | null;
    keywords?: string[] | null;
  };
  title: string;
  overview: string | null;
  overviewByAi?: boolean;
  overviewLang?: string | null; // язык описания фильма: узбекское есть не у всех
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
  community: { average: number | null; watchers: number; counts?: number[]; seen?: number; likes?: number };
  more: (WorkLite & { rating: number | null })[]; // ещё у того же режиссёра
  attribution: string | null;
  own?: boolean; // книга, которую добавил сам
  reading?: Reading | null; // только у книг
  sources?: { name: string; url: string }[];
}

export interface NewEntry {
  workId: string;
  watchedOn: string | null; // null — смотрел, не помню когда
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  hidden?: boolean; // «только я»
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

export type { BookYear };
export type PicKind = 'year' | 'block' | 'review' | 'quiz';
export type Recap = FilmYear & { read: BookYear | null };

export interface ImportStatus {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  total: number;
  matched: number;
  notFound: { id: string; title: string; year: number | null }[];
  lists: { key: string; title: string; cut: number; id?: string; made?: boolean }[];
}

export interface Api {
  readonly demo: boolean;
  login(): Promise<{ me: Me; startParam: string | null }>;
  diary(q: { year?: number; limit: number }): Promise<Diary>;
  search(q: string, kind: 'film' | 'series' | 'book'): Promise<SearchResult>;
  bookSearch(q: string): Promise<{ items: BookHit[]; partial: boolean }>; // в чужих базах
  addBook(refs: BookRefs): Promise<{ id: string }>;
  addOwnBook(b: { title: string; author: string; pages: number | null }): Promise<{ id: string }>;
  books(): Promise<{ items: MyBook[]; goal?: Goal | null; notes?: number; speed?: number | null; painting?: number }>; // painting — у скольких обложек цвета ещё считаются
  setGoal(year: number, books: number | null): Promise<void>;
  setBook(id: string, p: { status?: Shelf; page?: number; pages?: number; minutes?: number }): Promise<void>;
  markBook(id: string, p: { felt?: Felt[]; next?: boolean }): Promise<void>;
  removeBook(id: string): Promise<Gone>;
  setCover(id: string, photo: Blob): Promise<void>;
  dropCover(id: string): Promise<void>;
  addTmdb(tmdbId: number, kind?: 'film' | 'series'): Promise<{ id: string }>;
  work(id: string): Promise<WorkCard>;
  peers(id: string): Promise<WorkLite[][]>; // «Наравне с…»: ряд на каждый шаг шкалы
  patchEntry(id: string, p: EntryPatch): Promise<void>;
  createEntry(e: NewEntry, show: { title: string; poster: string | null; kind?: string }): Promise<EntryResult>;
  pendingDiary(): DiaryItem[]; // записи, которые ждут сети
  retryPending(clientId: string): void;
  deleteEntry(id: string, forget?: boolean): Promise<Gone>; // forget: отменили только что сделанную, в удалённое не кладём
  want(): Promise<{ items: TimedFilm[] }>;
  setWant(workId: string, on: boolean): Promise<void>;
  used(what: 'random' | 'blind'): Promise<void>; // счёт для автора, без фильма
  createPair(): Promise<{ code: string; link: string }>;
  pair(code: string): Promise<Pair>;
  joinPair(code: string): Promise<Pair>;
  popular(): Promise<{ items: TmdbLite[] }>;
  afisha(): Promise<AfishaDay>;
  hotBooks(): Promise<{ lists: HotShelf[] }>;
  adapted(id: string): Promise<Adapted>;
  facts(id: string): Promise<{ facts: Facts | null }>;
  person(id: number): Promise<Star>;
  setReview(entryId: string, r: { body: string; spoiler: boolean }): Promise<void>;
  dropReview(entryId: string): Promise<Gone>;
  trash: TrashApi;
  people: PeopleApi;
  splices: SplicesApi;
  events: EventsApi;
  clubs: ClubsApi;
  dating: DatingApi;
  lists: ListsApi;
  quiz: QuizApi;
  series: SeriesApi;
  notes: NotesApi;
  profile(): Promise<MyProfile>;
  countries(): Promise<Countries>;
  setFavorites(ids: string[]): Promise<void>;
  films(q: FilmQuery, offset: number): Promise<{ items: MyFilm[]; total: number; next: number | null }>;
  reviews(offset: number): Promise<{ items: MyReview[]; next: number | null }>;
  scale(kind?: 'film' | 'book'): Promise<Scale>;
  recap(year: number): Promise<Recap>;
  sendPicture(kind: PicKind, jpeg: Blob): Promise<void>; // придёт сообщением от бота
  putStory(kind: PicKind, jpeg: Blob): Promise<{ path: string; link: string | null }>; // адрес, откуда её заберёт Telegram
  importFile(file: File): Promise<{ id: string; total: number }>;
  setLang(l: Lang): Promise<void>;
  exportData(): Promise<void>; // файл придёт в бот
  deleteMe(): Promise<void>;
  sendFault(f: { crash: boolean; screen: string; message: string; stack: string | null; version: string }): Promise<void>;
  importStatus(id: string): Promise<ImportStatus>;
  openMovedLists(id: string): Promise<void>;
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
