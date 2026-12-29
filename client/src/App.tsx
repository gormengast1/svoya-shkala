import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Me } from './api/index.ts';
import { isPassing } from './api/outbox.ts';
import { FallbackBottom, FallbackTop } from './chrome.tsx';
import { BagCtx, fromSearch, lastPlace, remember, spot, tabBags, type Bag, type Lifted, type Spot } from './place.ts';
import { useRail, useWide } from './ui/media.ts';
import { Trash } from './screens/Trash.tsx';
import { MeCtx, NavCtx, routeFromStart, useNav, type Nav, type Route, type Tab } from './nav.tsx';
import { setScreen } from './report.ts';
import { keep, forgetKept, openKept } from './kept.ts';
import { bump, restore, useLinked } from './store.ts';
import { boot, inTelegram, startParam, tg } from './tg.ts';
import { applyRead, applyTextSize, applyTheme } from './theme.ts';
import { Icon } from './ui/Icon.tsx';
import { ToastHost } from './ui/Toast.tsx';
import { ErrorBox, Skeleton } from './ui/States.tsx';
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
import { Countries } from './screens/Countries.tsx';
import { Films } from './screens/Films.tsx';
import { Reviews } from './screens/Reviews.tsx';
import { Want } from './screens/Want.tsx';
import { Import } from './screens/Import.tsx';
import { Recap, YearBooks, YearFilms } from './screens/Recap.tsx';
import { Picture } from './screens/Picture.tsx';
import { Books } from './screens/Books.tsx';
import { Book } from './screens/Book.tsx';
import { Library } from './screens/Library.tsx';
import { Author } from './screens/Author.tsx';
import { BookStats } from './screens/BookStats.tsx';
import { Reader } from './screens/Reader.tsx';
import { OwnBook } from './screens/OwnBook.tsx';
import { PageSheet } from './screens/PageSheet.tsx';
import { Chance } from './screens/Chance.tsx';
import { Pair } from './screens/Pair.tsx';
import { List, ListAdd, Lists, ShelfAdd } from './lists/List.tsx';
import { Star } from './screens/Star.tsx';
import { opened } from './people/Opened.tsx';
import { Feed } from './people/Feed.tsx';
import { PeopleTab } from './people/PeopleTab.tsx';
import { Splice, SpliceNew } from './people/Splice.tsx';
import { EventEdit, EventPage } from './people/Events.tsx';
import { Club, PollNew } from './people/Clubs.tsx';
import { DateEdit, Matches } from './people/Dating.tsx';
import { Shows } from './series/Home.tsx';
import { People } from './people/People.tsx';
import { Follows, Person, PersonFilms, PersonReviews } from './people/Person.tsx';
import { Review } from './people/Review.tsx';
import { Notices } from './people/Notices.tsx';
import { OpenProfile } from './people/OpenProfile.tsx';
import { Cinema, Sessions } from './now/Cinema.tsx';
import { Hot } from './now/Hot.tsx';
import { Time } from './screens/Time.tsx';
import { Settings } from './screens/Settings.tsx';
import { keepLang, lang, tr } from './i18n.ts';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: tr('Кино'), icon: 'film' },
  { id: 'books', label: tr('Книги'), icon: 'book' },
  { id: 'people', label: tr('Люди'), icon: 'users' },
  { id: 'profile', label: tr('Профиль'), icon: 'profile' },
];

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [tab, setTabState] = useState<Tab>('home');
  const [stack, setStack] = useState<Spot[]>([]);
  const [sheet, setSheet] = useState<Lifted | null>(null);
  const [stage, setStage] = useState<HTMLElement | null>(null); // лист рисуется в ней
  const rail = useRail();
  const wide = useWide();

  const led = useRef(false);

  const start = useCallback(async () => {
    setErr(null);
    const uid = String(tg?.initDataUnsafe.user?.id ?? 0);
    // Показываем экран, а ссылку, по которой пришли, открываем один раз
    const enter = (me: Me, sp: string | null) => {
      if (me.opened) opened.tell();
      setMe(me);
      if (led.current) return;
      led.current = true;
      // перезагрузили: возвращаем туда, где был, а не по ссылке, с которой когда-то открыли
      const last = lastPlace(uid);
      const was = fromSearch(location.search) ?? (sp ? null : last);
      if (was) {
        Object.assign(tabBags[was.tab], was.bag);
        setTabState(was.tab);
        setStack(was.stack);
        return setSheet(was.sheet);
      }
      const r = routeFromStart(sp);
      if (r.tab) {
        Object.assign(tabBags[r.tab], r.bag);
        setTabState(r.tab);
      }
      if (r.route) setStack([spot(r.route)]);
    };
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
    applyTextSize();
    applyRead();
    document.addEventListener('visibilitychange', applyTextSize); // размер сменили в настройках и вернулись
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
      push: (r) => setStack((s) => [...s, spot(r)]),
      pop: () => setStack((s) => s.slice(0, -1)),
      log: (id) => setSheet({ id, kind: 'log' }),
      page: (id) => setSheet({ id, kind: 'page' }),
      quickLog: () => setStack((s) => [...s, spot({ name: 'quick', kind: tab === 'books' ? 'book' : tab === 'home' && tabBags.home.kind === 'series' ? 'series' : 'film' })]),
    }),
    [tab],
  );

  // из вкладки экран открывается первым: рядом с ней в широком окне он заменяет открытый
  const tabNav: Nav = useMemo(() => ({ ...nav, push: (r) => setStack([spot(r)]) }), [nav]);
  useEffect(() => {
    if (me) remember(tab, stack, sheet);
  }, [me, tab, stack, sheet]);

  const shown = sheet ? sheet.kind : (stack[stack.length - 1]?.route.name ?? tab);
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
  if (!me) {
    return (
      <div className="app">
        <main className="screen"><h1 className="sr">{tr('Кинокубрик')}</h1><Skeleton rows={6} /></main>
      </div>
    );
  }

  const top = stack[stack.length - 1];
  return (
    <MeCtx.Provider value={me}>
    <NavCtx.Provider value={nav}>
      <div className={`app${!inTelegram && top ? ' has-fb-back' : ''}${rail ? ' rails' : ''}${wide ? ' wide' : ''}`}>
        <NoLink />
        {/* «Сцена»: экраны, лист и тост. Свои нижние кнопки (вне Telegram) — под ней, лист их не закрывает */}
        <div className="stage" ref={setStage}>
          <ToastHost low={!!top || rail}>
            {rail && <TabBar tab={tab} />}
            <Layer active={!top || wide} front={!top} bag={tabBags[tab]} root>
              <NavCtx.Provider value={tabNav}>
                {tab === 'home' && <Home />}
                {tab === 'books' && <Books />}
                {tab === 'people' && <PeopleTab />}
                {tab === 'profile' && <Profile me={me} />}
              </NavCtx.Provider>
              {!rail && <TabBar tab={tab} />}
            </Layer>
            {wide && !top && <div className="layer none"><p className="note">{tr('Выбери слева фильм, книгу или раздел: откроется здесь')}</p></div>}
            <FallbackTop />
            {stack.map((x, i) => (
              <Layer key={x.key} active={i === stack.length - 1} front={i === stack.length - 1} bag={x.bag}>
                <Screen route={x.route} />
              </Layer>
            ))}
            {stage && sheet?.kind === 'page' && <PageSheet key={sheet.id} workId={sheet.id} onClose={() => setSheet(null)} onFinish={() => nav.log(sheet.id)} />}
            {stage && sheet?.kind === 'log' && (
              <LogSheet
                key={sheet.id}
                workId={sheet.id}
                onClose={() => setSheet(null)}
                onDone={() => {
                  setSheet(null);
                  setStack((s) => (s[s.length - 1]?.route.name === 'quick' ? s.slice(0, -1) : s));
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

// Экран. Нижние видны только после возврата; открылся или вернулись — фокус в нём, на прежнем месте
function Layer({ active, front, bag, root = false, children }: { active: boolean; front: boolean; bag: Bag; root?: boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLElement | null>(null);
  const start = useRef(root); // первый показ приложения: фокус не трогаем
  useEffect(() => {
    if (start.current) return void (start.current = false);
    const box = el.current!;
    if (!front || box.inert || box.contains(document.activeElement)) return;
    const to = last.current?.isConnected && !last.current.matches('input, textarea') ? last.current : box;
    to.focus({ preventScroll: true });
  }, [front]);
  return (
    <div ref={el} className={`layer${root ? ' root' : ''}${active ? '' : ' away'}`} inert={!active} tabIndex={-1} onFocusCapture={(e) => e.target !== el.current && (last.current = e.target)}>
      <BagCtx.Provider value={bag}>{children}</BagCtx.Provider>
    </div>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'film':
      return <Film id={route.id} />;
    case 'diary':
      return <Diary view={route.view} />;
    case 'shows':
      return <Shows status={route.status} />;
    case 'book':
      return <Book id={route.id} />;
    case 'reader':
      return <Reader id={route.id} file={route.file} />;
    case 'library':
      return <Library shelf={route.shelf} />;
    case 'own':
      return <OwnBook title={route.title} />;
    case 'search':
      return <Search logMode={false} kind={route.kind} into={route.into} q={route.q} />;
    case 'author':
      return <Author who={route.who} />;
    case 'bookStats':
      return <BookStats />;
    case 'films':
      return <Films rating={route.rating} liked={route.liked} again={route.again} country={route.country} />;
    case 'countries':
      return <Countries />;
    case 'reviews':
      return <Reviews />;
    case 'want':
      return <Want short={route.short} />;
    case 'cinema':
      return <Cinema />;
    case 'sessions':
      return <Sessions id={route.id} />;
    case 'hot':
      return <Hot />;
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
    case 'splice':
      return <Splice code={route.code} />;
    case 'spliceNew':
      return <SpliceNew />;
    case 'event':
      return <EventPage id={route.id} />;
    case 'eventForm':
      return <EventEdit id={route.id} club={route.club} />;
    case 'club':
      return <Club id={route.id} />;
    case 'pollForm':
      return <PollNew id={route.id} />;
    case 'dateForm':
      return <DateEdit />;
    case 'matches':
      return <Matches />;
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
    case 'trash':
      return <Trash />;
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
