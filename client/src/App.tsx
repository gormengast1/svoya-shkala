import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Me } from './api/index.ts';
import { isPassing } from './api/outbox.ts';
import { FallbackBottom, FallbackTop, useChrome } from './chrome.tsx';
import { MeCtx, NavCtx, routeFromStart, useNav, type Nav, type Route, type Tab } from './nav.tsx';
import { setScreen } from './report.ts';
import { keep, forgetKept, openKept } from './kept.ts';
import { bump, restore, useLinked } from './store.ts';
import { boot, inTelegram, startParam, tg } from './tg.ts';
import { applyTheme } from './theme.ts';
import { Icon } from './ui/Icon.tsx';
import { ToastHost } from './ui/Toast.tsx';
import { ErrorBox } from './ui/States.tsx';
import type { IconName } from './icons-data.ts';
import { Home } from './screens/Home.tsx';
import { Notes } from './screens/Notes.tsx';
import { Size } from './screens/Size.tsx';
import { Quiz } from './screens/Quiz.tsx';
import { Search } from './screens/Search.tsx';
import { Diary } from './screens/Diary.tsx';
import { Profile } from './screens/Profile.tsx';
import { Film } from './screens/Film.tsx';
import { LogSheet } from './screens/LogSheet.tsx';
import { Films } from './screens/Films.tsx';
import { Reviews } from './screens/Reviews.tsx';
import { Want } from './screens/Want.tsx';
import { Import } from './screens/Import.tsx';
import { Recap, YearBooks, YearFilms } from './screens/Recap.tsx';
import { Picture } from './screens/Picture.tsx';
import { Books } from './screens/Books.tsx';
import { Book } from './screens/Book.tsx';
import { Library } from './screens/Library.tsx';
import { Reader } from './screens/Reader.tsx';
import { OwnBook } from './screens/OwnBook.tsx';
import { PageSheet } from './screens/PageSheet.tsx';
import { Chance } from './screens/Chance.tsx';
import { Pair } from './screens/Pair.tsx';
import { List, ListAdd, Lists, ShelfAdd } from './lists/List.tsx';
import { Star } from './screens/Star.tsx';
import { opened } from './people/Opened.tsx';
import { Feed } from './people/Feed.tsx';
import { People } from './people/People.tsx';
import { Follows, Person, PersonFilms, PersonReviews } from './people/Person.tsx';
import { Review } from './people/Review.tsx';
import { Notices } from './people/Notices.tsx';
import { OpenProfile } from './people/OpenProfile.tsx';
import { Time } from './screens/Time.tsx';
import { Settings } from './screens/Settings.tsx';
import { keepLang, lang, tr } from './i18n.ts';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: tr('Кино'), icon: 'film' },
  { id: 'diary', label: tr('Дневник'), icon: 'diary' },
  { id: 'books', label: tr('Книги'), icon: 'book' },
  { id: 'profile', label: tr('Профиль'), icon: 'profile' },
];

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [tab, setTabState] = useState<Tab>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const [sheet, setSheet] = useState<{ id: string; kind: 'log' | 'page' } | null>(null);

  const led = useRef(false);

  const start = useCallback(async () => {
    setErr(null);
    // Показываем экран, а ссылку, по которой пришли, открываем один раз
    const enter = (me: Me, sp: string | null) => {
      if (me.opened) opened.tell();
      setMe(me);
      if (led.current) return;
      led.current = true;
      const r = routeFromStart(sp);
      if (r.tab) setTabState(r.tab);
      if (r.route) setStack([r.route]);
    };
    const uid = String(tg?.initDataUnsafe.user?.id ?? 0);
    const entering = api.login();
    let fresh = false;
    // вход и память телефона идут разом: кто раньше, тот и открывает приложение
    const old = api.demo ? Promise.resolve(false) : openKept(uid, lang).then((kept) => {
      restore(kept);
      if (fresh) return true;
      const me = kept.get('user') as Me | undefined;
      if (me) enter(me, startParam());
      return !!me;
    });
    entering.then(
      ({ me, startParam: sp }) => {
        fresh = true;
        // язык сменили на другом телефоне: открываемся заново уже на нём
        if (keepLang(me.lang)) return location.reload();
        enter(me, sp ?? startParam());
        void old.then(() => keep('user', me));
      },
      async (e: unknown) => {
        // нет связи, но есть что показать: остаёмся, полоса сверху об этом скажет
        const shown = await old;
        if (isPassing(e) && !(e instanceof ApiError && e.status === 401) && shown) return;
        // сервер отказал по существу: сохранённое этому человеку больше не показываем
        if (e instanceof ApiError && e.status === 403) await forgetKept(uid);
        setMe(null);
        setErr(e);
      },
    );
  }, []);

  useEffect(() => {
    applyTheme();
    boot(applyTheme);
    if (!inTelegram) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    void start();
  }, [start]);

  const nav: Nav = useMemo(
    () => ({
      tab,
      setTab: (t) => {
        setStack([]);
        setTabState(t);
      },
      push: (r) => setStack((s) => [...s, r]),
      pop: () => setStack((s) => s.slice(0, -1)),
      log: (id) => setSheet({ id, kind: 'log' }),
      page: (id) => setSheet({ id, kind: 'page' }),
      quickLog: () => setStack((s) => [...s, { name: 'quick', kind: tab === 'books' ? 'book' : 'film' }]),
    }),
    [tab],
  );

  const shown = sheet ? sheet.kind : (stack[stack.length - 1]?.name ?? tab);
  setScreen(me ? shown : 'start');

  if (err) {
    return (
      <div className="app">
        <main className="screen">
          <h1>{tr('Кинокубрик')}</h1>
          <ErrorBox error={err} retry={() => void start()} />
        </main>
      </div>
    );
  }
  if (!me) return <div className="app" aria-busy="true" />;

  const top = stack[stack.length - 1];
  return (
    <MeCtx.Provider value={me}>
    <NavCtx.Provider value={nav}>
      <div className={`app${!inTelegram && (top || sheet) ? ' has-fb-back' : ''}`}>
        <NoLink />
        {/* «Сцена»: экраны, лист и тост. Свои нижние кнопки (вне Telegram) — под ней, лист их не закрывает */}
        <div className="stage">
          <ToastHost low={!!top}>
            <FallbackTop />
            <Layer active={!top} under={!!sheet}>
              {tab === 'home' && <Home />}
              {tab === 'books' && <Books />}
              {tab === 'diary' && <Diary />}
              {tab === 'profile' && <Profile me={me} />}
              <TabBar tab={tab} />
            </Layer>
            {stack.map((route, i) => (
              <Layer key={i} active={i === stack.length - 1} under={!!sheet}>
                <Screen route={route} />
              </Layer>
            ))}
            {sheet?.kind === 'page' && <PageSheet key={sheet.id} workId={sheet.id} onClose={() => setSheet(null)} onFinish={() => nav.log(sheet.id)} />}
            {sheet?.kind === 'log' && (
              <LogSheet
                key={sheet.id}
                workId={sheet.id}
                onClose={() => setSheet(null)}
                onDone={() => {
                  setSheet(null);
                  setStack((s) => (s[s.length - 1]?.name === 'quick' ? s.slice(0, -1) : s));
                }}
              />
            )}
          </ToastHost>
        </div>
        <FallbackBottom />
      </div>
    </NavCtx.Provider>
    </MeCtx.Provider>
  );
}

// Связи нет: говорим, что видно сохранённое, и сами пробуем снова. Полоса не исчезает, пока связь не вернётся
const RETRY = 15_000;
function NoLink() {
  const linked = useLinked();
  useEffect(() => {
    if (linked) return;
    const again = () => void (document.hidden || bump());
    const t = window.setInterval(again, RETRY);
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [linked]);
  if (linked) return null;
  return (
    <div className="nolink" role="status">
      <Icon name="offline" size={20} />
      <span className="grow">{tr('Нет связи. Данные могли устареть')}</span>
      <button className="lk" onClick={bump}>{tr('Обновить')}</button>
    </div>
  );
}

// under: поверх открыт лист. Экран под ним виден, но нажать и прочесть диктором его нельзя
function Layer({ active, under, children }: { active: boolean; under: boolean; children: ReactNode }) {
  return (
    <div className={`layer${active ? '' : ' away'}`} inert={!active || under}>
      {children}
    </div>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'film':
      return <Film id={route.id} />;
    case 'book':
      return <Book id={route.id} />;
    case 'reader':
      return <Reader id={route.id} file={route.file} />;
    case 'library':
      return <Library shelf={route.shelf} />;
    case 'own':
      return <OwnBook title={route.title} />;
    case 'search':
      return <Search logMode={false} kind={route.kind} />;
    case 'films':
      return <Films rating={route.rating} liked={route.liked} again={route.again} />;
    case 'reviews':
      return <Reviews />;
    case 'want':
      return <Want short={route.short} />;
    case 'time':
      return <Time />;
    case 'chance':
      return <Chance films={route.films} blind={route.blind} />;
    case 'notes':
      return <Notes />;
    case 'size':
      return <Size size={route.size} />;
    case 'shelfAdd':
      return <ShelfAdd id={route.id} title={route.title} />;
    case 'quiz':
      return <Quiz />;
    case 'pair':
      return <Pair code={route.code} />;
    case 'star':
      return <Star id={route.id} />;
    case 'feed':
      return <Feed />;
    case 'people':
      return <People />;
    case 'person':
      return <Person handle={route.handle} />;
    case 'personFilms':
      return <PersonFilms handle={route.handle} who={route.who} />;
    case 'personReviews':
      return <PersonReviews handle={route.handle} who={route.who} />;
    case 'follows':
      return <Follows handle={route.handle} side={route.side} />;
    case 'lists':
      return <Lists handle={route.handle} who={route.who} />;
    case 'list':
      return <List id={route.id} />;
    case 'listAdd':
      return <ListAdd id={route.id} title={route.title} />;
    case 'review':
      return <Review id={route.id} />;
    case 'notices':
      return <Notices />;
    case 'open':
      return <OpenProfile />;
    case 'settings':
      return <Settings />;
    case 'recap':
      return <Recap year={route.year} />;
    case 'yearFilms':
      return <YearFilms title={route.title} items={route.items} />;
    case 'yearBooks':
      return <YearBooks title={route.title} items={route.items} />;
    case 'picture':
      return <Picture of={route.of} />;
    case 'import':
      return <Import />;
    case 'quick':
      return <Search logMode kind={route.kind ?? 'film'} />;
  }
}

function TabBar({ tab }: { tab: Tab }) {
  const nav = useNav();
  // на вкладках MainButton скрыт
  useChrome({});
  const item = (t: (typeof TABS)[number]) => (
    <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => nav.setTab(t.id)}>
      <span><Icon name={t.icon} /></span>
      {t.label}
    </button>
  );
  return (
    <nav className="tabbar" aria-label={tr('Разделы')}>
      {TABS.slice(0, 2).map(item)}
      <button className="add" onClick={() => nav.quickLog()}>
        <span><Icon name="plus" /></span>
        {tr('Записать')}
      </button>
      {TABS.slice(2).map(item)}
    </nav>
  );
}
