import { countsFrom, mean, percentile, percentileLabel, scaleState } from '@domain/scale.ts';
import { buildRecap } from '@domain/recap.ts';
import { peersByStep } from '@domain/peers.ts';
import { today } from '../format.ts';
import { lang } from '../i18n.ts';
import type { PeopleApi, SplicesApi, EventsApi, ClubsApi, DatingApi, ListsApi, NotesApi, QuizApi, Api, DiaryItem, WorkCard, WorkLite } from './types.ts';

// Демо без сервера: открывается в браузере и вне Telegram. Данные выдуманные,
// хранятся в localStorage этого браузера. Логика шкалы и итогов та же, что на сервере.

interface Film {
  id: string;
  title: string; // русское название
  original: string;
  year: number;
  runtime: number;
  genres: string[];
  countries: string[];
  overview: string;
  directors?: string[];
  poster?: string | null;
  actors?: string[];
  keywords?: string[];
  vote?: number;
  votes?: number;
}

const F = (id: string, title: string, original: string, year: number, runtime: number, genres: string[], countries: string[], overview = ''): Film => ({
  id, title, original, year, runtime, genres, countries, overview,
});

const DIRECTORS: Record<string, string> = {
  f01: 'Рюсукэ Хамагути',
  f02: 'Вим Вендерс',
  f03: 'Рюсукэ Хамагути',
  f04: 'Селин Сон',
  f05: 'Жюстин Трие',
  f06: 'Джонатан Глейзер',
  f07: 'Йоргос Лантимос',
  f08: 'Алекс Гарленд',
  f09: 'Шон Бейкер',
  f10: 'Корали Фаржа',
  f11: 'Паял Кападиа',
  f12: 'Брэйди Корбет',
  f13: 'Эдвард Бергер',
  f14: 'Валтер Саллес',
  f15: 'Гинтс Зилбалодис',
  f16: 'Пол Томас Андерсон',
  f17: 'Йоаким Триер',
  f18: 'Джафар Панахи',
  f19: 'Клебер Мендонса Фильо',
  f20: 'Оливер Лаше',
  f21: 'Клинт Бентли',
  f22: 'Хлоя Чжао',
  f23: 'Пак Чхан-ук',
  f24: 'Джош Сафди',
  f25: 'Кристофер Нолан',
  f26: 'На Хон-джин',
  f28: 'Луис Бунюэль',
  f29: 'Андрей Тарковский',
  f30: 'Ясудзиро Одзу',
  f31: 'Шанталь Акерман',
  f32: 'Вонг Карвай',
  f33: 'Сергей Параджанов',
  f34: 'Фрэнсис Форд Коппола',
  f35: 'Пон Джун-хо',
  f36: 'Селин Сьямма',
};

// Показать демо на других данных: страница кладёт их в window.KK_DEMO до загрузки приложения.
const custom = (window as { KK_DEMO?: { films: Film[]; entries: Entry[]; want: string[]; favorites?: string[]; start?: string } }).KK_DEMO;

export const CATALOG: Film[] = custom?.films ?? [
  F('f01', 'Зло не существует', 'Evil Does Not Exist', 2023, 106, ['Драма'], ['JP'], 'Деревня у леса и глэмпинг, который хотят построить у источника.'),
  F('f02', 'Идеальные дни', 'Perfect Days', 2023, 123, ['Драма'], ['JP', 'DE'], 'Хирайама моет общественные туалеты Токио и каждый день замечает что-то новое.'),
  F('f03', 'Сядь за руль моей машины', 'Drive My Car', 2021, 179, ['Драма'], ['JP'], 'Режиссёр ставит «Дядю Ваню» в Хиросиме, его возит молчаливая водитель.'),
  F('f04', 'Прошлые жизни', 'Past Lives', 2023, 106, ['Драма', 'Мелодрама'], ['US', 'KR'], 'Двое друзей детства встречаются через двадцать лет в Нью-Йорке.'),
  F('f05', 'Анатомия падения', 'Anatomy of a Fall', 2023, 151, ['Драма', 'Детектив'], ['FR'], 'Писательницу судят за смерть мужа, свидетель — их слепой сын.'),
  F('f06', 'Зона интересов', 'The Zone of Interest', 2023, 105, ['Драма', 'История'], ['GB', 'PL'], 'Семья коменданта Освенцима живёт за стеной лагеря.'),
  F('f07', 'Бедные-несчастные', 'Poor Things', 2023, 141, ['Фантастика', 'Комедия'], ['GB', 'IE'], 'Белла Бакстер заново открывает мир.'),
  F('f08', 'Падение империи', 'Civil War', 2024, 109, ['Боевик', 'Драма'], ['US'], 'Журналисты едут через охваченную войной Америку.'),
  F('f09', 'Анора', 'Anora', 2024, 139, ['Драма', 'Комедия'], ['US'], 'Стриптизёрша из Бруклина выходит замуж за сына олигарха.'),
  F('f10', 'Субстанция', 'The Substance', 2024, 141, ['Ужасы'], ['FR', 'GB'], 'Звезда фитнес-шоу пробует средство, которое делает её моложе.'),
  F('f11', 'Всё, что мы представляем светом', 'All We Imagine as Light', 2024, 118, ['Драма'], ['IN', 'FR'], 'Три медсестры в Мумбаи.'),
  F('f12', 'Бруталист', 'The Brutalist', 2024, 215, ['Драма'], ['US', 'HU'], 'Архитектор приезжает в Америку после войны.'),
  F('f13', 'Конклав', 'Conclave', 2024, 120, ['Триллер'], ['GB', 'US'], 'Кардиналы выбирают нового папу.'),
  F('f14', 'Я всё ещё здесь', "I'm Still Here", 2024, 137, ['Драма', 'История'], ['BR'], 'Семья в Рио после ареста отца.'),
  F('f15', 'Флоу', 'Flow', 2024, 85, ['Мультфильм'], ['LV'], 'Кот спасается от потопа на лодке.'),
  F('f16', 'Битва за битвой', 'One Battle After Another', 2025, 161, ['Боевик', 'Комедия'], ['US'], 'Бывший революционер ищет дочь.'),
  F('f17', 'Сентиментальная ценность', 'Sentimental Value', 2025, 133, ['Драма'], ['NO'], 'Режиссёр возвращается к дочерям с новым сценарием.'),
  F('f18', 'Это была просто случайность', 'It Was Just an Accident', 2025, 103, ['Драма', 'Триллер'], ['IR', 'FR'], 'Бывший заключённый узнаёт голос надзирателя.'),
  F('f19', 'Секретный агент', 'The Secret Agent', 2025, 158, ['Триллер'], ['BR'], 'Ресифи, 1977 год.'),
  F('f20', 'Сират', 'Sirāt', 2025, 115, ['Драма'], ['ES'], 'Отец ищет дочь на рейвах в марокканской пустыне.'),
  F('f21', 'Сны о поездах', 'Train Dreams', 2025, 102, ['Драма'], ['US'], 'Жизнь лесоруба в начале XX века.'),
  F('f22', 'Гамнет', 'Hamnet', 2025, 125, ['Драма'], ['GB'], 'Агнес и смерть сына.'),
  F('f23', 'Нет другого выбора', 'No Other Choice', 2025, 139, ['Комедия', 'Триллер'], ['KR'], 'Уволенный менеджер избавляется от конкурентов.'),
  F('f24', 'Марти Великолепный', 'Marty Supreme', 2025, 150, ['Драма', 'Спорт'], ['US'], 'Нью-йоркский пинг-понг 50-х.'),
  F('f25', 'Одиссея', 'The Odyssey', 2026, 172, ['Приключения'], ['US'], 'Одиссей возвращается домой после Троянской войны.'),
  F('f26', 'Надежда', 'Hope', 2026, 160, ['Фантастика'], ['KR'], 'Портовый город и что-то в море.'),
  F('f27', 'Верити', 'Verity', 2026, 118, ['Триллер'], ['US'], 'Писательница дописывает чужую серию книг.'),
  F('f28', 'Ангел-истребитель', 'El ángel exterminador', 1962, 95, ['Драма', 'Комедия'], ['MX'], 'Гости не могут выйти из гостиной.'),
  F('f29', 'Сталкер', 'Сталкер', 1979, 162, ['Фантастика', 'Драма'], ['SU'], 'Проводник ведёт двоих в Зону.'),
  F('f30', 'Токийская повесть', 'Tōkyō monogatari', 1953, 136, ['Драма'], ['JP'], 'Старики приезжают к детям в Токио.'),
  F('f31', 'Жанна Дильман', 'Jeanne Dielman', 1975, 202, ['Драма'], ['BE', 'FR'], 'Три дня вдовы в Брюсселе.'),
  F('f32', 'Любовное настроение', 'In the Mood for Love', 2000, 98, ['Драма', 'Мелодрама'], ['HK'], 'Гонконг, 1962 год, соседи.'),
  F('f33', 'Цвет граната', 'Sayat Nova', 1969, 79, ['Драма'], ['SU'], 'Жизнь поэта Саят-Новы в картинах.'),
  F('f34', 'Крёстный отец', 'The Godfather', 1972, 175, ['Криминал', 'Драма'], ['US'], 'Семья Корлеоне.'),
  F('f35', 'Паразиты', 'Parasite', 2019, 132, ['Триллер', 'Комедия'], ['KR'], 'Бедная семья устраивается к богатой.'),
  F('f36', 'Портрет девушки в огне', 'Portrait de la jeune fille en feu', 2019, 122, ['Драма', 'Мелодрама'], ['FR'], 'Художница пишет портрет невесты.'),
];

const byId = new Map(CATALOG.map((f) => [f.id, f]));
const directors = (f: Film) => f.directors ?? (DIRECTORS[f.id] ? [DIRECTORS[f.id]!] : null);
const lite = (f: Film): WorkLite => ({ id: f.id, title: f.title, year: f.year, poster: f.poster ?? null });

const timed = (f: Film) => ({ ...lite(f), runtime: f.runtime, directors: directors(f), genres: f.genres });

interface Entry {
  id: string;
  workId: string;
  watchedOn: string;
  rating: number | null;
  rewatch: boolean;
  liked: boolean;
  inCinema: boolean;
  review: string | null;
  createdAt: string;
}
interface State {
  entries: Entry[];
  want: string[];
  favorites?: string[];
}

const KEY = custom ? 'kk.demo.custom' : 'kk.demo.v1';

// Начальная история: ~70 записей за 2025–2026, оценки разные, чтобы шкала уже была.
function seed(): State {
  let x = 7;
  const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const ratings = [2, 2.5, 3, 3, 3.5, 3.5, 3.5, 4, 4, 4, 4.5, 4.5, 5, 1.5, 3, 4];
  const entries: Entry[] = [];
  const pool = CATALOG.filter((f) => !['f25', 'f26', 'f27'].includes(f.id));
  const start = new Date('2025-01-05').getTime();
  const end = new Date('2026-12-11').getTime();
  for (let i = 0; i < 72; i++) {
    const f = pool[i % pool.length]!;
    const t = start + ((end - start) * i) / 71 + Math.floor(rnd() * 3) * 864e5;
    const d = new Date(Math.min(t, end)).toISOString().slice(0, 10);
    entries.push({
      id: `e${i}`,
      workId: f.id,
      watchedOn: d,
      rating: rnd() < 0.08 ? null : pick(ratings),
      rewatch: i >= pool.length,
      liked: rnd() < 0.3,
      inCinema: f.year >= 2025 && rnd() < 0.5,
      review: rnd() < 0.15 ? 'Смотреть в зале, не дома.' : null,
      createdAt: new Date(t).toISOString(),
    });
  }
  return { entries, want: ['f25', 'f26', 'f27', 'f21', 'f22'], favorites: ['f29', 'f32', 'f02', 'f33'] };
}

function load(): State {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return JSON.parse(s) as State;
  } catch {
    /* сломанные данные — начнём заново */
  }
  return custom ? { entries: custom.entries, want: custom.want, favorites: custom.favorites } : seed();
}

const wait = <T,>(v: T, ms = 180) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export function createDemoApi(): Api {
  const gone = new Map<string, () => unknown>(); // удалённое: чем вернуть
  let st = load();
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {
      /* хранилище закрыто (встроенная страница): живём до перезагрузки */
    }
  };

  // шкала: последняя оценка каждого фильма
  function counts(): number[] {
    return countsFrom(lastRated().map((e) => e.rating!));
  }

  // последняя оценка фильма: то же правило, что у шкалы на сервере
  function lastRated(): Entry[] {
    const last = new Map<string, Entry>();
    for (const e of sorted()) if (e.rating != null && !last.has(e.workId)) last.set(e.workId, e);
    return [...last.values()];
  }

  function item(e: Entry): DiaryItem {
    const f = byId.get(e.workId)!;
    return {
      id: e.id, workId: e.workId, title: f.title, year: f.year, poster: f.poster ?? null, directors: directors(f), watchedOn: e.watchedOn || null, rating: e.rating,
      rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema, hasReview: !!e.review, createdAt: e.createdAt,
    };
  }

  const sorted = () => [...st.entries].sort((a, b) => b.watchedOn.localeCompare(a.watchedOn) || b.createdAt.localeCompare(a.createdAt));

  return {
    demo: true,
    login: () => wait({ me: { id: 'demo', name: 'Гость', lang }, startParam: custom?.start ?? null }),

    diary({ year, limit }) {
      const all = sorted().filter((e) => e.watchedOn && (!year || e.watchedOn.startsWith(`${year}-`)));
      return wait({ items: all.slice(0, limit).map(item), total: all.length, next: null });
    },

    search(q, kind) {
      if (kind !== 'film') return wait({ local: [], external: [] });
      const s = q.trim().toLowerCase();
      const local = CATALOG.filter((f) => f.title.toLowerCase().includes(s) || f.original.toLowerCase().includes(s))
        .slice(0, 20)
        .map((f) => ({ ...lite(f), kind: 'film', directors: directors(f) }));
      return wait({ local, external: [] }, 250);
    },

    // книги живут в чужих базах, в демо их нет и выдумывать не будем
    bookSearch: () => wait({ items: [], partial: false }),
    addBook: () => Promise.reject(new Error('Книги работают только в Telegram')),
    addOwnBook: () => Promise.reject(new Error('Книги работают только в Telegram')),
    books: () => wait({ items: [] }),
    setBook: () => Promise.reject(new Error('Книги работают только в Telegram')),
    markBook: () => Promise.reject(new Error('Книги работают только в Telegram')),
    removeBook: () => Promise.reject(new Error('Книги работают только в Telegram')),
    setCover: () => Promise.reject(new Error('Книги работают только в Telegram')),
    dropCover: () => Promise.reject(new Error('Книги работают только в Telegram')),

    // серий выдумывать не будем: в демо сериалов нет, как и книг
    series: {
      popular: () => wait({ items: [] }), mine: () => wait({ items: [] }), days: () => wait({ items: [] }),
      of: () => Promise.reject(new Error('Сериалы работают только в Telegram')), mark: () => Promise.reject(new Error('Сериалы работают только в Telegram')),
      status: () => Promise.reject(new Error('Сериалы работают только в Telegram')), rate: () => Promise.reject(new Error('Сериалы работают только в Telegram')),
      rateSeason: () => Promise.reject(new Error('Сериалы работают только в Telegram')),
    },
    addTmdb: () => Promise.reject(new Error('В демо каталог ограничен')),

    work(id) {
      const f = byId.get(id);
      if (!f) return Promise.reject(new Error('Нет такого фильма'));
      const mine = sorted().filter((e) => e.workId === id);
      const by = directors(f);
      const c = counts();
      const ready = scaleState(c).ready;
      const last = mine.find((e) => e.rating != null);
      const p = last && ready ? percentile(c, last.rating!) : null;
      const card: WorkCard = {
        work: { id, originalTitle: f.original, year: f.year, runtimeMin: f.runtime, posterPath: f.poster ?? null, genres: f.genres, countries: f.countries, directors: by, tmdbId: null, vote: f.vote ?? null, votes: f.votes ?? null },
        title: f.title,
        overview: f.overview || null,
        want: st.want.includes(id),
        my: {
          rating: last?.rating ?? null,
          percentile: p,
          label: p == null ? null : percentileLabel(p),
          scale: c,
          ratedEntry: last?.id ?? null,
          liked: mine.some((e) => e.liked),
          history: mine.map((e) => ({ id: e.id, watchedOn: e.watchedOn || null, rating: e.rating, rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema, review: e.review, spoiler: false })),
        },
        community: custom ? { average: null, watchers: 1 } : { average: 3.6, watchers: 12 },
        more: CATALOG.filter((x) => x.id !== id && directors(x)?.some((d) => by?.includes(d))).map((x) => ({
          ...lite(x),
          rating: lastRated().find((e) => e.workId === x.id)?.rating ?? null,
        })),
        attribution: null,
      };
      return wait(card);
    },

    peers(id) {
      const f = byId.get(id)!;
      const rated = lastRated().map((e) => {
        const w = byId.get(e.workId)!;
        return { ...lite(w), rating: e.rating!, genres: w.genres, directors: directors(w), watchedOn: e.watchedOn || null, liked: e.liked };
      });
      return wait(peersByStep({ id, year: f.year, genres: f.genres, directors: directors(f) }, rated));
    },

    patchEntry(id, p) {
      const e = st.entries.find((x) => x.id === id);
      if (!e) return Promise.reject(new Error('Запись не найдена'));
      Object.assign(e, p);
      save();
      return wait(undefined);
    },

    createEntry(e) {
      const id = `e${Date.now()}`;
      st.entries.push({
        id, workId: e.workId, watchedOn: e.watchedOn ?? '', rating: e.rating, rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema,
        review: e.review?.body ?? null, createdAt: new Date().toISOString(),
      });
      st.want = st.want.filter((w) => w !== e.workId); // записал — убираем из «Хочу»
      save();
      const c = counts();
      const state = scaleState(c);
      const p = e.rating != null && state.ready ? percentile(c, e.rating) : null;
      return wait({ id, percentile: p, label: p == null ? null : percentileLabel(p), scale: state }, 300);
    },

    pendingDiary: () => [],
    retryPending: () => {},

    deleteEntry(id) {
      for (const e of st.entries) if (e.id === id) gone.set(id, () => st.entries.push(e));
      st.entries = st.entries.filter((e) => e.id !== id);
      save();
      return wait({ trash: id });
    },

    want: () => wait({ items: st.want.map((id) => timed(byId.get(id)!)) }),
    setWant(workId, on) {
      st.want = on ? [workId, ...st.want.filter((w) => w !== workId)] : st.want.filter((w) => w !== workId);
      save();
      return wait(undefined);
    },

    used: async () => {},
    createPair: () => Promise.reject(new Error('Вдвоём выбирают в Telegram: в демо второго человека нет')),
    pair: () => Promise.reject(new Error('Вдвоём выбирают в Telegram: в демо второго человека нет')),
    joinPair: () => Promise.reject(new Error('Вдвоём выбирают в Telegram: в демо второго человека нет')),
    adapted: () => wait({ books: [], films: [] }),
    facts: () => wait({ facts: null }),
    person: () => Promise.reject(new Error('Страницы людей кино есть в Telegram')),
    setReview(id, r) {
      const e = st.entries.find((x) => x.id === id);
      if (!e) return Promise.reject(new Error('Запись не найдена'));
      e.review = r.body;
      save();
      return wait(undefined);
    },
    dropReview(id) {
      const e = st.entries.find((x) => x.id === id);
      const was = e?.review ?? null;
      gone.set(`r${id}`, () => e && (e.review = was));
      if (e) e.review = null;
      save();
      return wait({ trash: `r${id}` });
    },
    // в демо вернуть можно, пока страница открыта
    trash: {
      all: () => wait({ items: [], next: null }),
      restore(id) {
        gone.get(id)?.();
        gone.delete(id);
        save();
        return wait(undefined);
      },
      clear: () => wait(undefined),
    },
    // людей в демо нет: выдуманных не показываем, экраны прячут всё это по api.demo
    setGoal: () => Promise.reject(new Error('Книги работают только в Telegram')),
    notes: new Proxy({} as NotesApi, { get: () => () => Promise.reject(new Error('Книги работают только в Telegram')) }),
    quiz: new Proxy({} as QuizApi, { get: () => () => Promise.reject(new Error('Киноквиз работает в Telegram')) }),
    lists: new Proxy({} as ListsApi, { get: () => () => Promise.reject(new Error('Списки работают в Telegram')) }),
    splices: new Proxy({} as SplicesApi, { get: () => () => Promise.reject(new Error('Играют в Telegram')) }),
    events: new Proxy({} as EventsApi, { get: () => () => Promise.reject(new Error('Показы есть в Telegram')) }),
    clubs: new Proxy({} as ClubsApi, { get: () => () => Promise.reject(new Error('Клубы есть в Telegram')) }),
    dating: new Proxy({} as DatingApi, { get: () => () => Promise.reject(new Error('Знакомства есть в Telegram')) }),
    people: new Proxy({} as PeopleApi, { get: () => () => Promise.reject(new Error('Подписки работают в Telegram')) }),
    popular: () => wait({ items: [] }), // выдумывать популярное не будем
    afisha: () => wait({ day: '', at: null, films: [], updating: false }), // и сеансы тоже
    hotBooks: () => wait({ lists: [] }),

    countries() {
      const seen = [...new Set(st.entries.map((e) => e.workId))].map((id) => byId.get(id)!);
      const n = new Map<string, number>();
      for (const c of seen.flatMap((f) => f.countries ?? [])) n.set(c, (n.get(c) ?? 0) + 1);
      return wait({ items: [...n].map(([code, k]) => ({ code, n: k })).sort((a, b) => b.n - a.n), unknown: seen.filter((f) => !f.countries?.length).length });
    },
    profile: () =>
      wait({
        favorites: (st.favorites ?? []).map((id) => lite(byId.get(id)!)),
        counts: {
          books: 0,
          films: new Set(st.entries.map((e) => e.workId)).size,
          diary: st.entries.filter((e) => e.watchedOn).length,
          liked: new Set(st.entries.filter((e) => e.liked).map((e) => e.workId)).size,
          reviews: st.entries.filter((e) => e.review).length,
          want: st.want.length,
        },
        years: [...st.entries.reduce((m, e) => {
          const y = Number(e.watchedOn.slice(0, 4));
          return y ? m.set(y, (m.get(y) ?? new Set()).add(e.workId)) : m;
        }, new Map<number, Set<string>>())].map(([year, ids]) => ({ year, n: ids.size, books: 0 })).sort((a, b) => b.year - a.year),
      }),
    setFavorites(ids) {
      st.favorites = ids;
      save();
      return wait(undefined);
    },

    films({ sort, rating, liked, again, min, maxMin, country, limit = 60 }, offset) {
      const last = new Map(lastRated().map((e) => [e.workId, e.rating]));
      const hearts = new Set(st.entries.filter((e) => e.liked).map((e) => e.workId));
      const views = new Map<string, number>();
      for (const e of st.entries) views.set(e.workId, (views.get(e.workId) ?? 0) + 1);
      const all = [...new Set(sorted().map((e) => e.workId))]
        .map((id) => ({ ...timed(byId.get(id)!), rating: last.get(id) ?? null, liked: hearts.has(id) }))
        .filter((f) => (rating == null || f.rating === rating) && (!liked || f.liked)
          && (!country || !!byId.get(f.id)!.countries?.includes(country)) && (!again || views.get(f.id)! > 1) && (min == null || (f.rating ?? 0) >= min) && (maxMin == null || (f.runtime ?? 999) <= maxMin));
      if (sort === 'views') all.sort((a, b) => views.get(b.id)! - views.get(a.id)!);
      if (sort === 'runtime') all.sort((a, b) => (b.runtime ?? 0) - (a.runtime ?? 0));
      if (sort === 'rating') all.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      if (sort === 'year') all.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
      if (sort === 'title') all.sort((a, b) => a.title.localeCompare(b.title, 'ru'));
      return wait({ items: all.slice(offset, offset + limit), total: all.length, next: offset + limit < all.length ? offset + limit : null });
    },

    reviews(offset) {
      const all = sorted().filter((e) => e.review);
      return wait({
        items: all.slice(offset, offset + 20).map((e) => ({ ...item(e), body: e.review!, spoiler: false })),
        next: offset + 20 < all.length ? offset + 20 : null,
      });
    },

    scale() {
      const c = counts();
      return wait({ counts: c, state: scaleState(c), mean: mean(c) });
    },

    recap(year) {
      return wait({
        ...buildRecap(
          year,
          st.entries.map((e) => {
            const f = byId.get(e.workId)!;
            return {
              workId: f.id, title: f.title, poster: f.poster ?? null, watchedOn: e.watchedOn || null, rating: e.rating, rewatch: e.rewatch, liked: e.liked,
              inCinema: e.inCinema, runtimeMin: f.runtime, genres: f.genres, countries: f.countries, released: f.year,
              directors: directors(f), actors: f.actors ?? null, keywords: f.keywords ?? [], vote: f.vote ?? null, votes: f.votes ?? null,
            };
          }),
          today(),
        ),
        read: null,
      });
    },

    sendPicture: () => Promise.reject(new Error('Картинку присылает бот: в демо его нет')),
    putStory: () => Promise.reject(new Error('Истории есть только в Telegram')),
    importFile: () => Promise.reject(new Error('Импорт работает только в Telegram: в демо нет сервера')),
    setLang: () => wait(undefined),
    exportData: () => Promise.reject(new Error('Файл с данными приходит в бот: в демо его нет')),
    deleteMe: () => Promise.reject(new Error('В демо удалять нечего')),
    sendFault: async () => {},
    importStatus: () => Promise.reject(new Error('Импорт работает только в Telegram')),
    openMovedLists: () => Promise.reject(new Error('Импорт работает только в Telegram')),
  };
}

export function resetDemo() {
  localStorage.removeItem(KEY);
}
