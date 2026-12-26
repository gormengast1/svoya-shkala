import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Me } from './api/index.ts';
import { FallbackBottom, FallbackTop, setButtonColors, useChrome } from './chrome.tsx';
import { NavCtx, routeFromStart, useNav, type Nav, type Route, type Tab } from './nav.tsx';
import { boot, colorScheme, inTelegram, paintChrome, startParam } from './tg.ts';
import { Icon } from './ui/Icon.tsx';
import { ToastHost } from './ui/Toast.tsx';
import { ErrorBox } from './ui/States.tsx';
import type { IconName } from './icons-data.ts';
import { Home } from './screens/Home.tsx';
import { Search } from './screens/Search.tsx';
import { Diary } from './screens/Diary.tsx';
import { Profile } from './screens/Profile.tsx';
import { Film } from './screens/Film.tsx';
import { LogSheet } from './screens/LogSheet.tsx';
import { Films } from './screens/Films.tsx';
import { Reviews } from './screens/Reviews.tsx';
import { Want } from './screens/Want.tsx';
import { Import } from './screens/Import.tsx';
import { Recap } from './screens/Recap.tsx';

function applyTheme() {
  const dark = colorScheme() === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  paintChrome(v('--bg'));
  setButtonColors({ surface: v('--surface'), text: v('--text'), main: v('--red'), onMain: v('--on-red') });
}

const TABS: { id: Tab; label: string; icon: IconName; active: IconName }[] = [
  { id: 'home', label: 'Фильмы', icon: 'home', active: 'home-solid' },
  { id: 'search', label: 'Поиск', icon: 'search', active: 'search-solid' },
  { id: 'diary', label: 'Дневник', icon: 'diary', active: 'diary' },
  { id: 'profile', label: 'Профиль', icon: 'profile', active: 'profile-solid' },
];

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [tab, setTabState] = useState<Tab>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const [sheet, setSheet] = useState<{ id: string } | null>(null);

  const start = useCallback(() => {
    setErr(null);
    api.login().then(
      ({ me, startParam: sp }) => {
        setMe(me);
        const r = routeFromStart(sp ?? startParam());
        if (r.tab) setTabState(r.tab);
        if (r.route) setStack([r.route]);
      },
      setErr,
    );
  }, []);

  useEffect(() => {
    applyTheme();
    boot(applyTheme);
    if (!inTelegram) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    start();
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
      log: (id) => setSheet({ id }),
      quickLog: () => setStack((s) => [...s, { name: 'quick' }]),
    }),
    [tab],
  );

  if (err) {
    return (
      <div className="app">
        <main className="screen">
          <h1>Кинокубрик</h1>
          <ErrorBox error={err} retry={start} />
        </main>
      </div>
    );
  }
  if (!me) return <div className="app" aria-busy="true" />;

  const top = stack[stack.length - 1];
  return (
    <NavCtx.Provider value={nav}>
      <div className={`app${!inTelegram && (top || sheet) ? ' has-fb-back' : ''}`}>
        {/* «Сцена»: экраны, лист и тост. Свои нижние кнопки (вне Telegram) — под ней, лист их не закрывает */}
        <div className="stage">
          <ToastHost low={!!top}>
            <FallbackTop />
            <Layer active={!top}>
              {tab === 'home' && <Home />}
              {tab === 'search' && <Search logMode={false} />}
              {tab === 'diary' && <Diary />}
              {tab === 'profile' && <Profile me={me} />}
              <TabBar tab={tab} />
            </Layer>
            {stack.map((route, i) => (
              <Layer key={i} active={i === stack.length - 1}>
                <Screen route={route} />
              </Layer>
            ))}
            {sheet && (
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
  );
}

function Layer({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div className="layer" inert={!active}>
      {children}
    </div>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'film':
      return <Film id={route.id} />;
    case 'films':
      return <Films rating={route.rating} liked={route.liked} />;
    case 'reviews':
      return <Reviews />;
    case 'want':
      return <Want />;
    case 'recap':
      return <Recap year={route.year} />;
    case 'import':
      return <Import />;
    case 'quick':
      return <Search logMode />;
  }
}

function TabBar({ tab }: { tab: Tab }) {
  const nav = useNav();
  // на вкладках MainButton скрыт
  useChrome({});
  const item = (t: (typeof TABS)[number]) => (
    <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => nav.setTab(t.id)}>
      <Icon name={tab === t.id ? t.active : t.icon} />
      {t.label}
    </button>
  );
  return (
    <nav className="tabbar" aria-label="Разделы">
      {TABS.slice(0, 2).map(item)}
      <button className="add" aria-label="Записать фильм" onClick={() => nav.quickLog()}>
        <Icon name="plus" size={26} />
      </button>
      {TABS.slice(2).map(item)}
    </nav>
  );
}
