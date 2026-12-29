import { useEffect, useRef, useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { shareLink } from '../tg.ts';
import { LinkRow, Sec } from '../ui/Bits.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { PersonRow, useAct } from './bits.tsx';

export function useInvite() {
  const { busy, act } = useAct();
  return { busy, invite: () => void act(async () => shareLink((await api.people.link()).link, tr('Мой дневник фильмов в Кинокубрике'))) };
}

// Найти людей: по имени или из тех, чьи оценки ближе к твоим
export function People() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [text, setText] = useParam<string>('q', '');
  const [q, setQ] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const d = useLoad(async () => ({ q, items: (await api.people.find(q)).items }), [q]);
  // подписался: строка остаётся на месте, хотя сервер теперь ставит её в конец
  const order = useRef({ q: '', at: new Map<string, number>() });
  if (d.data && (order.current.q !== d.data.q || order.current.at.size === 0)) order.current = { q: d.data.q, at: new Map(d.data.items.map((p, i) => [p.handle, i])) };
  const place = (h: string) => order.current.at.get(h) ?? 99;
  const items = d.data ? [...d.data.items].sort((a, b) => place(a.handle) - place(b.handle)) : [];
  const { invite } = useInvite();
  const hint = tr('Имя или @имя профиля');
  return (
    <main className="screen">
      <h1>{tr('Люди')}</h1>
      <input className="fld" type="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" placeholder={hint} aria-label={hint} value={text} maxLength={60} onChange={(e) => setText(e.target.value)} />
      {!q && <div className="list"><LinkRow icon="users" text={tr('Позвать друга')} note={tr('Ссылка на твой профиль в Telegram')} onClick={invite} /></div>}
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {d.data && d.data.items.length > 0 && (
        <>
          {!q && <Sec title={tr('Кого почитать')} />}
          <div className="list">{items.map((p) => <PersonRow key={p.handle} p={p} />)}</div>
          {!q && <p className="note">{tr('Сверху те, чьи оценки ближе к твоим')}</p>}
        </>
      )}
      {d.data?.items.length === 0 && (
        <Empty title={q ? tr('Никого не нашли') : tr('Открытых профилей пока нет')}>
          <p className="note">{q ? tr('Находятся только те, кто открыл свой профиль') : tr('Позови друга, и вы сможете подписаться друг на друга')}</p>
        </Empty>
      )}
    </main>
  );
}
