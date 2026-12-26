import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Me } from './api/index.ts';
import { FallbackBottom, FallbackTop, setButtonColors, useChrome } from './chrome.tsx';
import { setDark } from './theme.ts';
import { ActiveCtx, NavCtx, routeFromStart, useNav as useNav, type Nav, type Route, type Tab } from './nav.tsx';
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
import { Want } from './screens/Want.tsx';
import { Import } from './screens/Import.tsx';
import { Recap } from './screens/Recap.tsx';

function applyTheme() {
  const dark = colorScheme() === 'dark';
  setDark(dark);
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  paintChrome(v('--bg'));
  setButtonColors({ surface: v('--surface'), text: v('--text'), bg: v('--bg') });
}

const TABS: { id: Tab; label: string; icon: IconName; active: IconName }[] = [
  { id: 'home', label: 'Главная', icon: 'home', active: 'home-solid' },
  { id: 'search', label: 'Поиск', icon: 'search', active: 'search-solid' },
  { id: 'diary', label: 'Дневник', icon: 'diary', active: 'diary' },
  { id: 'profile', label: 'Профиль', icon: 'profile', active: 'profile-solid' },
];

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [tab, setTabState] = useState<Tab>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const [sheet, setSheet] = useState<{ id: string; rating: number | null } | null>(null);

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
      log: (id, rating = null) => setSheet({ id, rating }),
      quickLog: () => setStack((s) => [...s, { name: 'quick' }]),
    }),
    [tab],
  );

  if (err) {
    return (
      <div className="app">
        <main className="screen">
          <h1 className="D h1">Кинокубрик</h1>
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
                <Screen route={route} onPaintEnd={applyTheme} />
              </Layer>
            ))}
            {sheet && (
              <LogSheet
                key={sheet.id}
                workId={sheet.id}
                rating={sheet.rating}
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
    <ActiveCtx.Provider value={active}>
      <div className="layer" inert={!active}>
        {children}
      </div>
    </ActiveCtx.Provider>
  );
}

function Screen({ route, onPaintEnd }: { route: Route; onPaintEnd: () => void }) {
  switch (route.name) {
    case 'film':
      return <Film id={route.id} onPaintEnd={onPaintEnd} />;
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
  return (
    <div className="tabbar">
      <nav aria-label="Разделы">
        {TABS.map((t) => (
          <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => nav.setTab(t.id)}>
            <Icon name={tab === t.id ? t.active : t.icon} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <button className="fab" aria-label="Записать фильм" onClick={() => nav.quickLog()}>
        <Icon name="plus" size={28} />
      </button>
    </div>
  );
}

