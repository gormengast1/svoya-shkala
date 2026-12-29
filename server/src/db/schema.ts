import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Felt } from '../domain/felt.ts';
import type { PrivacySettings } from '../domain/privacy.ts';
import type { Question } from '../domain/quiz.ts';
import type { SpliceFilm } from '../domain/splice.ts';
import type { ImportedList } from '../import/letterboxd.ts';

// Оценки храним в полузвёздах: 1…10 (0,5 → 1, 5 → 10), чтобы не было дробей в базе.

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const id = () => uuid('id').primaryKey().defaultRandom();
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum('role', ['user', 'organizer', 'admin']);
export const workKindEnum = pgEnum('work_kind', ['film', 'series', 'book']);
export const statusEnum = pgEnum('user_work_status', ['want', 'waiting', 'in_progress', 'paused', 'dropped', 'done']);
export const sourceEnum = pgEnum('entry_source', ['manual', 'import', 'bot']);
export const rsvpEnum = pgEnum('rsvp', ['want', 'going', 'attended', 'missed']);

// ── Люди ───────────────────────────────────────────────
export const users = pgTable('users', {
  id: id(),
  tgId: bigint('tg_id', { mode: 'number' }).notNull().unique(),
  name: text('name').notNull(),
  photoUrl: text('photo_url'),
  lang: text('lang').notNull().default('ru'), // ru | uz-latn | uz-cyrl | en
  timezone: text('timezone').notNull().default('Asia/Tashkent'),
  city: text('city').default('Tashkent'),
  role: roleEnum('role').notNull().default('user'),
  privacy: jsonb('privacy').$type<PrivacySettings>(),
  notificationGroups: jsonb('notification_groups').$type<Record<'social' | 'events' | 'people' | 'works', boolean>>(),
  // Открытый профиль (api/people.ts). openedAt = null: человека не видит никто. Открывается при первом входе (services/openProfile.ts)
  handle: text('handle').unique(),
  bio: text('bio'),
  showPhoto: boolean('show_photo').notNull().default(false),
  openedAt: timestamp('opened_at', { withTimezone: true }),
  mutedAt: timestamp('muted_at', { withTimezone: true }), // профиль закрыл автор приложения по жалобе
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // через 30 дней — стирание
});

// В какие дни человек открывал приложение: по ним считаем, сколько людей пользуется
export const userDays = pgTable(
  'user_days',
  {
    day: date('day').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.day, t.userId] })],
);

// Чем пользуются: человек, день, что. Ни фильмов, ни текста
export const usedDays = pgTable(
  'used_days',
  {
    day: date('day').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    what: text('what').notNull(), // services/stats.ts, USED
  },
  (t) => [primaryKey({ columns: [t.day, t.userId, t.what] })],
);

// Выбор вдвоём: код знает тот, кому дали ссылку. Живёт сутки (domain/pairs.ts)
export const pairs = pgTable(
  'pairs',
  {
    code: text('code').primaryKey(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    guestId: uuid('guest_id').references(() => users.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [index('pairs_owner').on(t.ownerId, t.createdAt)],
);

// Склейка (domain/splice.ts): фильмы по очереди, соседние связывает общий человек. Код знают двое
export const splices = pgTable(
  'splices',
  {
    code: text('code').primaryKey(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    guestId: uuid('guest_id').references(() => users.id, { onDelete: 'cascade' }),
    state: text('state').$type<'waiting' | 'playing' | 'done'>().notNull().default('waiting'),
    ownerTurn: boolean('owner_turn').notNull().default(false), // первый фильм назвал тот, кто позвал
    closed: text('closed').$type<'end' | 'quiet'>(), // закончили сами или три дня тишины
    ownerHint: jsonb('owner_hint').$type<{ n: number; films: number[] }>(), // подсказка одна на партию, помним, к какому ходу
    guestHint: jsonb('guest_hint').$type<{ n: number; films: number[] }>(),
    movedAt: timestamp('moved_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: created(),
  },
  (t) => [index('splices_owner').on(t.ownerId, t.movedAt), index('splices_guest').on(t.guestId, t.movedAt)],
);
export const spliceMoves = pgTable(
  'splice_moves',
  {
    code: text('code').notNull().references(() => splices.code, { onDelete: 'cascade' }),
    n: smallint('n').notNull(),
    byOwner: boolean('by_owner').notNull(),
    film: jsonb('film').$type<SpliceFilm>().notNull(),
    tmdbId: integer('tmdb_id').notNull(),
    viaId: integer('via_id'), // через кого склеили с прошлым
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.code, t.n] }), uniqueIndex('splice_film').on(t.code, t.tmdbId)],
);

// Сбои без личных данных (services/faults.ts): одинаковые сложены в одну строку
export const faults = pgTable('faults', {
  id: text('id').primaryKey(), // отпечаток: где и что сломалось
  side: text('side').notNull(),
  place: text('place').notNull(),
  message: text('message').notNull(),
  stack: text('stack'),
  version: text('version').notNull(),
  times: integer('times').notNull().default(1),
  firstAt: timestamp('first_at', { withTimezone: true }).notNull().defaultNow(),
  lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
  toldAt: timestamp('told_at', { withTimezone: true }), // когда бот написал автору
});

// Скольких людей задел сбой
export const faultPeople = pgTable(
  'fault_people',
  {
    faultId: text('fault_id').notNull().references(() => faults.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    firstAt: timestamp('first_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.faultId, t.userId] }), index('fault_people_user').on(t.userId, t.firstAt)],
);

export const follows = pgTable(
  'follows',
  {
    followerId: uuid('follower_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    followeeId: uuid('followee_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index('follows_followee').on(t.followeeId)],
);

export const blocks = pgTable(
  'blocks',
  {
    blockerId: uuid('blocker_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })],
);

// ── Каталог ────────────────────────────────────────────
export const works = pgTable(
  'works',
  {
    id: id(),
    kind: workKindEnum('kind').notNull(),
    tmdbId: integer('tmdb_id'),
    googleBooksId: text('google_books_id'),
    openLibraryId: text('open_library_id'),
    fantlabId: integer('fantlab_id'),
    // своя книга человека: видна только ему и уходит вместе с ним
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'cascade' }),
    originalTitle: text('original_title').notNull(),
    year: smallint('year'),
    runtimeMin: smallint('runtime_min'),
    ended: boolean('ended'), // сериал закончился; null у фильмов и книг
    pages: smallint('pages'),
    countries: text('countries').array(),
    genres: text('genres').array(),
    directors: text('directors').array(), // у книги авторы
    releaseDate: date('release_date'),
    posterPath: text('poster_path'),
    backdropPath: text('backdrop_path'),
    popularity: real('popularity'),
    vote: real('vote'), // средняя оценка в TMDB, 0…10
    votes: integer('votes'),
    actors: text('actors').array(), // первые восемь в титрах
    keywords: text('keywords').array(), // null — у TMDB ещё не спрашивали
    refreshedAt: timestamp('refreshed_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('works_tmdb').on(t.kind, t.tmdbId),
    uniqueIndex('works_gbooks').on(t.googleBooksId),
    uniqueIndex('works_openlibrary').on(t.openLibraryId),
    uniqueIndex('works_fantlab').on(t.fantlabId),
    index('works_added_by').on(t.addedBy),
  ],
);

// Ответы TMDB для карточки и страницы человека, уже разобранные (services/filmFacts.ts)
export const tmdbKept = pgTable('tmdb_kept', {
  key: text('key').primaryKey(), // movie:603:ru, person:6384:en
  data: jsonb('data').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

// Киноквиз дня: один на всех. Ответы лежат здесь же и наружу до ответа не уходят
export const quizzes = pgTable('quizzes', {
  day: date('day').primaryKey(), // по Ташкенту
  questions: jsonb('questions').$type<Question[]>().notNull(),
  createdAt: created(),
});

export const quizPicks = pgTable('quiz_picks', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  day: date('day').notNull().references(() => quizzes.day, { onDelete: 'cascade' }),
  picks: smallint('picks').array().notNull().default([]), // номер выбранного ответа на каждый вопрос
  score: smallint('score').notNull().default(0),
  done: boolean('done').notNull().default(false),
}, (t) => [primaryKey({ columns: [t.userId, t.day] }), index('quiz_picks_day').on(t.day)]);

export const workTexts = pgTable(
  'work_texts',
  {
    workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    lang: text('lang').notNull(),
    title: text('title').notNull(),
    overview: text('overview'),
    source: text('source').notNull(), // tmdb | google | ai | edit
  },
  (t) => [primaryKey({ columns: [t.workId, t.lang] })],
);

export const editions = pgTable('editions', {
  id: id(),
  workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
  lang: text('lang').notNull(),
  translator: text('translator'),
  pages: smallint('pages'),
  isbn13: text('isbn13'),
  addedBy: uuid('added_by').references(() => users.id),
  approved: boolean('approved').notNull().default(true), // книги от людей — после проверки
});

export const episodes = pgTable(
  'episodes',
  {
    id: id(),
    workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    season: smallint('season').notNull(),
    number: smallint('number').notNull(),
    title: text('title'),
    titleEn: text('title_en'),
    airDate: date('air_date'),
    runtimeMin: smallint('runtime_min'),
  },
  (t) => [uniqueIndex('episodes_unique').on(t.workId, t.season, t.number)],
);

// ── Дневник ────────────────────────────────────────────
export const entries = pgTable(
  'entries',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    editionId: uuid('edition_id').references(() => editions.id),
    watchedOn: date('watched_on'), // null — дата неизвестна (импорт)
    rating2: smallint('rating2'), // 1…10 или null
    rewatch: boolean('rewatch').notNull().default(false),
    liked: boolean('liked').notNull().default(false),
    inCinema: boolean('in_cinema').notNull().default(false),
    unfinishedAtMin: smallint('unfinished_at_min'), // «не досмотрел»: в шкалу не идёт
    festival: text('festival'),
    hidden: boolean('hidden').notNull().default(false),
    source: sourceEnum('source').notNull().default('manual'),
    clientId: text('client_id'), // для повторной отправки без дублей
    tags: text('tags').array(),
    createdAt: created(),
  },
  (t) => [
    index('entries_user_date').on(t.userId, t.watchedOn),
    index('entries_work').on(t.workId),
    uniqueIndex('entries_client').on(t.userId, t.clientId),
  ],
);

export const reviews = pgTable('reviews', {
  id: id(),
  entryId: uuid('entry_id').notNull().unique().references(() => entries.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  spoiler: boolean('spoiler').notNull().default(false),
  draft: boolean('draft').notNull().default(false),
  removedAt: timestamp('removed_at', { withTimezone: true }), // убрана по жалобе: видит только автор
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
});

export const reviewLikes = pgTable(
  'review_likes',
  {
    reviewId: uuid('review_id').notNull().references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.userId] })],
);

export const comments = pgTable(
  'comments',
  {
    id: id(),
    reviewId: uuid('review_id').notNull().references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('comments_review').on(t.reviewId, t.createdAt), index('comments_user').on(t.userId, t.createdAt)],
);

// «Подписался», «понравилась рецензия», «ответил». key не даёт одному и тому же прийти дважды
export const notices = pgTable(
  'notices',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    kind: text('kind').notNull(), // follow | like | comment
    actorId: uuid('actor_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    reviewId: uuid('review_id').references(() => reviews.id, { onDelete: 'cascade' }),
    commentId: uuid('comment_id').references(() => comments.id, { onDelete: 'cascade' }),
    seen: boolean('seen').notNull().default(false),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] }), index('notices_user').on(t.userId, t.createdAt)],
);

export const userWorks = pgTable(
  'user_works',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    status: statusEnum('status').notNull(),
    editionId: uuid('edition_id').references(() => editions.id),
    progress: integer('progress'), // страница, % или номер серии
    progressUnit: text('progress_unit'), // pages | percent | episodes
    pages: smallint('pages'), // страниц в своём издании, если не как в каталоге
    customPoster: text('custom_poster'),
    nextAt: timestamp('next_at', { withTimezone: true }), // поставил книгу первой на полке «Дальше»
    felt: text('felt').array().$type<Felt[]>(), // какой была книга (domain/felt.ts)
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workId] }), index('user_works_status').on(t.userId, t.status)],
);

// Свои фото обложек, JPEG до 400 КБ
export const covers = pgTable(
  'covers',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    data: bytea('data').notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex('covers_one').on(t.userId, t.workId)],
);

// Цвета корешка по адресу обложки. null — картинку прочитать не вышло, второй раз не пробуем
export const coverSpines = pgTable('cover_spines', {
  poster: text('poster').primaryKey(),
  colours: text('colours').array().$type<[string, string]>(),
  createdAt: created(),
});

export const progressEvents = pgTable(
  'progress_events',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    amount: integer('amount').notNull(),
    minutes: smallint('minutes'), // сколько читал, если засекал время
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('progress_user_work').on(t.userId, t.workId, t.at)],
);

// Цитаты и заметки к книге. Видит их только хозяин. Номер даёт телефон: повтор и «Вернуть» безопасны
export const bookNotes = pgTable('book_notes', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  workId: uuid('work_id').notNull().references(() => works.id),
  quote: boolean('quote').notNull(), // цитата из книги, иначе своя заметка
  page: integer('page'),
  body: text('body').notNull(),
  createdAt: created(),
}, (t) => [index('book_notes_user').on(t.userId, t.createdAt), index('book_notes_work').on(t.userId, t.workId)]);

// О чём бот уже написал сам: сводка месяца (key — месяц) и забытая книга (key — книга и день последней отметки)
export const nudges = pgTable('nudges', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), // digest | book
  key: text('key').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.key] })]);

// Картинка для истории: Telegram забирает её по адресу. Живёт сутки, у человека одна
export const storyPictures = pgTable('story_pictures', {
  id: id(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  data: bytea('data').notNull(),
  createdAt: created(),
});

// Сколько книг человек хочет прочитать за год
export const readingGoals = pgTable('reading_goals', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  year: smallint('year').notNull(),
  books: smallint('books').notNull(),
  createdAt: created(), // темп считаем с этого дня, а не с января
}, (t) => [primaryKey({ columns: [t.userId, t.year] })]);

export const episodeMarks = pgTable(
  'episode_marks',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    episodeId: uuid('episode_id').notNull().references(() => episodes.id, { onDelete: 'cascade' }),
    skipped: boolean('skipped').notNull().default(false),
    rating2: smallint('rating2'),
    watchedOn: date('watched_on'), // null — отметили сразу много: день неизвестен, в дневник не идёт
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.episodeId] })],
);

// Оценка сезона целиком. На шкалу не влияет: там одна оценка на сериал
export const seasonRatings = pgTable(
  'season_ratings',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    season: smallint('season').notNull(),
    rating2: smallint('rating2').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workId, t.season] })],
);

// ── Шкала (считается при каждой записи) ────────────────
export const userScale = pgTable(
  'user_scale',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // film (фильмы и сериалы) | book
    counts: integer('counts').array().notNull(), // 10 счётчиков
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

// ── Списки и советы ────────────────────────────────────
export const lists = pgTable('lists', {
  id: id(),
  ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  kind: text('kind').notNull().default('own'), // own | favorites4 | top | editorial | club
  ranked: boolean('ranked').notNull().default(false),
  hidden: boolean('hidden').notNull().default(false),
  note: text('note'),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp('removed_at', { withTimezone: true }), // убран по жалобе: виден только хозяину
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // удалил сам: 30 дней лежит в «Недавно удалённом»
  shelf: boolean('shelf').notNull().default(false), // книжная полка: стоит в «Книгах», а не среди списков
  sourceKey: text('source_key'), // перенесён из Letterboxd: адрес списка там
}, (t) => [index('lists_owner').on(t.ownerId, t.updatedAt)]);

// Недавно удалённое: сама строка целиком, чтобы вернуть её какой была (services/trash.ts). Списки лежат у себя с deleted_at
export const trash = pgTable('trash', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), // кто удалил, он же вернёт
  kind: text('kind').notNull(), // entry | review | note | book | comment
  workId: uuid('work_id').references(() => works.id, { onDelete: 'cascade' }),
  data: jsonb('data').notNull(),
  createdAt: created(),
}, (t) => [index('trash_user').on(t.userId, t.createdAt), index('trash_created').on(t.createdAt)]);

export const listItems = pgTable(
  'list_items',
  {
    listId: uuid('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    position: integer('position').notNull(),
    note: text('note'),
  },
  (t) => [primaryKey({ columns: [t.listId, t.workId] }), index('list_items_work').on(t.workId)],
);

export const recommendations = pgTable('recommendations', {
  id: id(),
  fromId: uuid('from_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  toId: uuid('to_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  workId: uuid('work_id').notNull().references(() => works.id),
  phrase: text('phrase'), // до 140 знаков
  status: text('status').notNull().default('new'), // new | wanted | removed | seen
  createdAt: created(),
});

// ── Клубы ──────────────────────────────────────────────
// Кто хочет проводить показы. Решает автор кнопкой в боте
export const organizerRequests = pgTable('organizer_requests', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  about: text('about').notNull(),
  status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

export const clubs = pgTable('clubs', {
  id: id(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  about: text('about'),
  chatUrl: text('chat_url'), // группа в Telegram
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const clubMembers = pgTable(
  'club_members',
  {
    clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clubId, t.userId] }), index('club_members_user').on(t.userId)],
);

// Что смотреть дальше: от трёх до пяти фильмов, голос можно менять до конца
export const polls = pgTable('polls', {
  id: id(),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'cascade' }),
  works: uuid('works').array().notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdAt: created(),
});
export const pollVotes = pgTable(
  'poll_votes',
  {
    pollId: uuid('poll_id').notNull().references(() => polls.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.userId] })],
);

// ── Афиша ──────────────────────────────────────────────
export const events = pgTable('events', {
  id: id(),
  organizerId: uuid('organizer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id').references(() => clubs.id, { onDelete: 'set null' }),
  workId: uuid('work_id').references(() => works.id),
  title: text('title').notNull(),
  place: text('place').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  price: text('price'),
  ticketUrl: text('ticket_url'),
  seats: integer('seats'),
  note: text('note'),
  status: text('status').notNull().default('published'), // draft | published | cancelled | past
  createdAt: created(),
});

export const eventRsvps = pgTable(
  'event_rsvps',
  {
    eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: rsvpEnum('status').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

// ── Знакомства (18+) ───────────────────────────────────
export const datingProfiles = pgTable('dating_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  approved: boolean('approved').notNull().default(false), // проверка до показа другим
  lookingFor: text('looking_for').array(),
  phrase: text('phrase'),
  birthYear: smallint('birth_year'),
  district: text('district'),
  hideAge: boolean('hide_age').notNull().default(false),
  hideDistrict: boolean('hide_district').notNull().default(false),
  paused: boolean('paused').notNull().default(false),
  onlySameEvent: boolean('only_same_event').notNull().default(false),
  photoKey: text('photo_key'),
  cardId: uuid('card_id').notNull().unique().defaultRandom(), // под этим номером анкету видят другие: номер человека наружу не идёт
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }), // пусто: ждёт проверки
  askedAt: timestamp('asked_at', { withTimezone: true }).notNull().defaultNow(),
});

export const swipes = pgTable(
  'swipes',
  {
    fromId: uuid('from_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    toId: uuid('to_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    interested: boolean('interested').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.fromId, t.toId] })],
);

// кто кому открыл своё фото
export const photoShares = pgTable(
  'photo_shares',
  {
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    viewerId: uuid('viewer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    photo: boolean('photo').notNull().default(false),
    telegram: text('telegram'), // имя в Telegram, которое открыл сам
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.viewerId] })],
);

export const matchScores = pgTable(
  'match_scores',
  {
    a: uuid('a').notNull().references(() => users.id, { onDelete: 'cascade' }),
    b: uuid('b').notNull().references(() => users.id, { onDelete: 'cascade' }),
    score: real('score').notNull(),
    reasons: jsonb('reasons').notNull(),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.a, t.b] })],
);

// ── Служебное ──────────────────────────────────────────
// Список из файла и что с ним стало. id нет, пока не перенесён или когда не поместился
export type MovedList = ImportedList & { id?: string; made?: boolean };

export const imports = pgTable('imports', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  source: text('source').notNull(), // letterboxd | goodreads | kinopoisk-extension
  fileKey: text('file_key'),
  status: text('status').notNull().default('queued'), // queued | running | done | failed
  total: integer('total').notNull().default(0),
  matched: integer('matched').notNull().default(0),
  lists: jsonb('lists').$type<MovedList[]>().notNull().default([]),
  createdAt: created(),
});

export const importRows = pgTable('import_rows', {
  id: id(),
  importId: uuid('import_id').notNull().references(() => imports.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  year: smallint('year'),
  payload: jsonb('payload').notNull(),
  workId: uuid('work_id').references(() => works.id),
  confidence: real('confidence'),
  status: text('status').notNull().default('pending'), // pending | matched | not-found | fixed
});

export const reports = pgTable('reports', {
  id: id(),
  reporterId: uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetType: text('target_type').notNull(), // user | review | comment | list | event | message | dating
  targetId: text('target_id').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: created(),
});

export const aiCalls = pgTable('ai_calls', {
  id: id(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  feature: text('feature').notNull(), // advisor | describe-search | portrait | translate
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  ms: integer('ms').notNull(),
  createdAt: created(),
});

export const auditLog = pgTable('audit_log', {
  id: id(),
  actorTgId: bigint('actor_tg_id', { mode: 'number' }),
  action: text('action').notNull(),
  details: jsonb('details'),
  createdAt: created(),
});

// Очередь фоновых задач (jobs/queue.ts). key не даёт поставить одно и то же дважды.
export const jobQueue = pgTable(
  'job_queue',
  {
    id: id(),
    name: text('name').notNull(),
    key: text('key'),
    data: jsonb('data').notNull(),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [uniqueIndex('job_queue_name_key').on(t.name, t.key), index('job_queue_run_at').on(t.runAt)],
);
