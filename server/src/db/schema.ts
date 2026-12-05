import {
  bigint,
  boolean,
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
import type { PrivacySettings } from '../domain/privacy.ts';

// Оценки храним в полузвёздах: 1…10 (0,5 → 1, 5 → 10), чтобы не было дробей в базе.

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
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // через 30 дней — стирание
});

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
    originalTitle: text('original_title').notNull(),
    year: smallint('year'),
    runtimeMin: smallint('runtime_min'),
    pages: smallint('pages'),
    countries: text('countries').array(),
    genres: text('genres').array(),
    releaseDate: date('release_date'),
    posterPath: text('poster_path'),
    popularity: real('popularity'),
    refreshedAt: timestamp('refreshed_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex('works_tmdb').on(t.kind, t.tmdbId),
    uniqueIndex('works_gbooks').on(t.googleBooksId),
  ],
);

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
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
});

export const userWorks = pgTable(
  'user_works',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    status: statusEnum('status').notNull(),
    editionId: uuid('edition_id').references(() => editions.id),
    progress: integer('progress'), // страница, % или номер серии
    progressUnit: text('progress_unit'), // pages | percent | episodes
    customPoster: text('custom_poster'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workId] }), index('user_works_status').on(t.userId, t.status)],
);

export const progressEvents = pgTable(
  'progress_events',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    amount: integer('amount').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('progress_user_work').on(t.userId, t.workId, t.at)],
);

export const episodeMarks = pgTable(
  'episode_marks',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    episodeId: uuid('episode_id').notNull().references(() => episodes.id, { onDelete: 'cascade' }),
    skipped: boolean('skipped').notNull().default(false),
    rating2: smallint('rating2'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.episodeId] })],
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
  createdAt: created(),
});

export const listItems = pgTable(
  'list_items',
  {
    listId: uuid('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id),
    position: integer('position').notNull(),
    note: text('note'),
  },
  (t) => [primaryKey({ columns: [t.listId, t.workId] })],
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

// ── Афиша ──────────────────────────────────────────────
export const events = pgTable('events', {
  id: id(),
  organizerId: uuid('organizer_id').notNull().references(() => users.id),
  workId: uuid('work_id').references(() => works.id),
  kind: text('kind').notNull().default('screening'), // screening | book | talk
  title: text('title').notNull(),
  place: text('place').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  price: text('price'),
  ticketUrl: text('ticket_url'),
  seats: integer('seats'),
  status: text('status').notNull().default('published'), // draft | review | published | cancelled | past
  visibility: text('visibility').notNull().default('public'), // public | invite (домашний показ)
  inviteToken: text('invite_token').unique(),
  homeAddress: text('home_address'), // только для домашнего показа; гостям — за 3 часа
  hall: text('hall'),
  langs: text('langs').array().notNull().default([]), // ru | uz | en | original | subtitles
  durationMin: integer('duration_min'),
  registration: text('registration'), // link | phone
  seriesId: uuid('series_id'),
  dedupKey: text('dedup_key'),
  sources: jsonb('sources').notNull().default([]), // откуда пришёл анонс: [{by, at, text?}]
  movedFrom: timestamp('moved_from', { withTimezone: true }),
  checkinSecret: text('checkin_secret'),
  createdAt: created(),
});

// Черновик из пересланного поста: разбор хранится, пока человек не опубликует или не удалит.
export const eventDrafts = pgTable('event_drafts', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  parsed: jsonb('parsed').notNull(),
  createdAt: created(),
});

// Каналы организаторов, из которых приложение само собирает афишу (docs/events.md, «Автосбор»).
export const eventSources = pgTable('event_sources', {
  id: id(),
  channel: text('channel').notNull().unique(), // имя публичного канала без @
  title: text('title'),
  defaultPlace: text('default_place'), // если в постах место не пишут
  kind: text('kind').notNull().default('screening'),
  trusted: boolean('trusted').notNull().default(false), // true — сразу в афишу, иначе через админ-бот
  organizerId: uuid('organizer_id').references(() => users.id), // от чьего имени события; null — от админа
  enabled: boolean('enabled').notNull().default(true),
  lastPostId: integer('last_post_id'),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  lastError: text('last_error'),
  failures: integer('failures').notNull().default(0),
  createdAt: created(),
});

// «Хочу на большом экране» — спрос для организаторов.
export const bigScreenWants = pgTable(
  'big_screen_wants',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    workId: uuid('work_id').notNull().references(() => works.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workId] })],
);

export const eventRsvps = pgTable(
  'event_rsvps',
  {
    eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: rsvpEnum('status').notNull(),
    confirmed: boolean('confirmed').notNull().default(true), // домашний показ: хозяин подтверждает гостя
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }), // «был» по QR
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
  about: text('about'), // «о себе», до 300 знаков
  birthYear: smallint('birth_year'),
  district: text('district'),
  hideAge: boolean('hide_age').notNull().default(false),
  hideDistrict: boolean('hide_district').notNull().default(false),
  paused: boolean('paused').notNull().default(false),
  onlySameEvent: boolean('only_same_event').notNull().default(false),
  photoKey: text('photo_key'),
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
export const imports = pgTable('imports', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  source: text('source').notNull(), // letterboxd | goodreads | kinopoisk-extension
  fileKey: text('file_key'),
  status: text('status').notNull().default('queued'), // queued | running | done | failed
  total: integer('total').notNull().default(0),
  matched: integer('matched').notNull().default(0),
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
  reporterId: uuid('reporter_id').notNull().references(() => users.id),
  targetType: text('target_type').notNull(), // user | review | event | message | dating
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
