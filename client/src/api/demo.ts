import { countsFrom, mean, percentile, percentileLabel, scaleState } from '@domain/scale.ts';
import { buildRecap } from '@domain/recap.ts';
import type { Api, DiaryItem, WorkCard, WorkLite } from './types.ts';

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
}

const F = (id: string, title: string, original: string, year: number, runtime: number, genres: string[], countries: string[], overview = ''): Film => ({
  id, title, original, year, runtime, genres, countries, overview,
});

export const CATALOG: Film[] = [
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
const lite = (f: Film): WorkLite => ({ id: f.id, title: f.title, year: f.year, poster: null });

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
}

const KEY = 'kk.demo.v1';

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
  return { entries, want: ['f25', 'f26', 'f27', 'f21', 'f22'] };
}

function load(): State {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return JSON.parse(s) as State;
  } catch {
    /* сломанные данные — начнём заново */
  }
  return seed();
}

const wait = <T,>(v: T, ms = 180) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export function createDemoApi(): Api {
  let st = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(st));

  // шкала: последняя оценка каждого фильма
  function counts(): number[] {
    const last = new Map<string, Entry>();
    for (const e of st.entries) {
      if (e.rating == null) continue;
      const p = last.get(e.workId);
      if (!p || p.watchedOn < e.watchedOn || (p.watchedOn === e.watchedOn && p.createdAt < e.createdAt)) last.set(e.workId, e);
    }
    return countsFrom([...last.values()].map((e) => e.rating!));
  }

  function item(e: Entry): DiaryItem {
    const f = byId.get(e.workId)!;
    return {
      id: e.id, workId: e.workId, title: f.title, year: f.year, poster: null, watchedOn: e.watchedOn, rating: e.rating,
      rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema, hasReview: !!e.review, createdAt: e.createdAt,
    };
  }

  const sorted = () => [...st.entries].sort((a, b) => b.watchedOn.localeCompare(a.watchedOn) || b.createdAt.localeCompare(a.createdAt));

  return {
    demo: true,
    login: () => wait({ me: { id: 'demo', name: 'Гость', lang: 'ru' }, startParam: null }),

    diary(offset = 0) {
      const all = sorted();
      const items = all.slice(offset, offset + 40).map(item);
      return wait({ items, total: all.length, next: offset + 40 < all.length ? offset + 40 : null });
    },

    search(q) {
      const s = q.trim().toLowerCase();
      const local = CATALOG.filter((f) => f.title.toLowerCase().includes(s) || f.original.toLowerCase().includes(s))
        .slice(0, 20)
        .map((f) => ({ ...lite(f), kind: 'film' }));
      return wait({ local, external: [] }, 250);
    },

    addTmdb: () => Promise.reject(new Error('В демо каталог ограничен')),

    work(id) {
      const f = byId.get(id);
      if (!f) return Promise.reject(new Error('Нет такого фильма'));
      const mine = st.entries.filter((e) => e.workId === id).sort((a, b) => b.watchedOn.localeCompare(a.watchedOn));
      const c = counts();
      const ready = scaleState(c).ready;
      const last = mine.find((e) => e.rating != null);
      const p = last && ready ? percentile(c, last.rating!) : null;
      const card: WorkCard = {
        work: { id, originalTitle: f.original, year: f.year, runtimeMin: f.runtime, posterPath: null, genres: f.genres, countries: f.countries, tmdbId: null },
        title: f.title,
        overview: f.overview || null,
        want: st.want.includes(id),
        my: {
          rating: last?.rating ?? null,
          percentile: p,
          label: p == null ? null : percentileLabel(p),
          scale: ready ? c : null,
          history: mine.map((e) => ({ id: e.id, watchedOn: e.watchedOn, rating: e.rating, rewatch: e.rewatch })),
        },
        community: { average: 3.6, watchers: 12 },
        attribution: null,
      };
      return wait(card);
    },

    createEntry(e) {
      const id = `e${Date.now()}`;
      st.entries.push({
        id, workId: e.workId, watchedOn: e.watchedOn, rating: e.rating, rewatch: e.rewatch, liked: e.liked, inCinema: e.inCinema,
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

    deleteEntry(id) {
      st.entries = st.entries.filter((e) => e.id !== id);
      save();
      return wait(undefined);
    },

    want: () => wait({ items: st.want.map((id) => lite(byId.get(id)!)) }),
    setWant(workId, on) {
      st.want = on ? [workId, ...st.want.filter((w) => w !== workId)] : st.want.filter((w) => w !== workId);
      save();
      return wait(undefined);
    },

    scale() {
      const c = counts();
      return wait({ counts: c, state: scaleState(c), mean: mean(c) });
    },

    recap(year) {
      return wait(
        buildRecap(
          year,
          st.entries.map((e) => {
            const f = byId.get(e.workId)!;
            return {
              workId: f.id, title: f.title, poster: null, watchedOn: e.watchedOn, rating: e.rating, rewatch: e.rewatch, liked: e.liked,
              inCinema: e.inCinema, runtimeMin: f.runtime, genres: f.genres, countries: f.countries,
            };
          }),
        ),
      );
    },

    importFile: () => Promise.reject(new Error('Импорт работает только в Telegram: в демо нет сервера')),
    importStatus: () => Promise.reject(new Error('Импорт работает только в Telegram')),
  };
}

export function resetDemo() {
  localStorage.removeItem(KEY);
}
