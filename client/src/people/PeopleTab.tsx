import type { ReactNode } from 'react';
import { api } from '../api/index.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useParam } from '../place.ts';
import { QuizCard } from '../screens/Quiz.tsx';
import { useLoad } from '../store.ts';
import { Chips, LinkRow, Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { CardItem, PersonRow } from './bits.tsx';
import { Clubs } from './Clubs.tsx';
import { Dating } from './Dating.tsx';
import { Events } from './Events.tsx';
import { Games } from './Splice.tsx';
import { useInvite } from './People.tsx';

type Part = 'feed' | 'play' | 'events' | 'clubs' | 'dating';
const PARTS: [Part, string][] = [['feed', tr('Лента')], ['play', tr('Игры')], ['events', tr('Показы')], ['clubs', tr('Клубы')], ['dating', tr('Знакомства')]];

// Всё, где есть другие люди. Первый вопрос: что нового у друзей
export function PeopleTab() {
  const nav = useNav();
  const [part, setPart] = useParam<Part>('part', 'feed', PARTS.map(([p]) => p));
  const social = useLoad(() => (api.demo ? Promise.resolve(null) : api.people.me()), [], 'social');
  const s = social.data;
  if (api.demo) return <Shell><Empty title={tr('Люди есть только в Telegram')}><p className="note">{tr('В демо никого не показываем: выдуманных людей здесь нет')}</p></Empty></Shell>;
  return (
    <Shell>
      <div className="row" style={{ gap: 4 }}>
        <button type="button" className="fld find grow" onClick={() => nav.push({ name: 'people' })}><Icon name="search" size={20} />{tr('Найти людей')}</button>
        <button className="ib" style={{ marginRight: -12 }} aria-label={s?.unseen ? tr('Уведомления, новых: {0}', s.unseen) : tr('Уведомления')} onClick={() => nav.push({ name: 'notices' })}><Icon name="bell" />{!!s?.unseen && <i className="dot at" />}</button>
      </div>
      <Chips label={tr('Раздел')} value={part} options={PARTS.filter(([p]) => p !== 'dating' || s?.dating)} onChange={setPart} />
      {part === 'feed' && <News closed={!!s && !s.open} turns={s?.turns ?? 0} onTurns={() => setPart('play')} />}
      {part === 'play' && <Play />}
      {part === 'events' && <Events />}
      {part === 'clubs' && <Clubs />}
      {part === 'dating' && (s?.dating ? <Dating /> : s && <Empty title={tr('Знакомства пока закрыты')} />)}
    </Shell>
  );
}

const Shell = ({ children }: { children: ReactNode }) => <main className="screen"><h1 className="sr">{tr('Люди')}</h1>{children}</main>;

// turns — в скольких партиях ждут твоего хода: это важнее новостей, поэтому стоит первым
function News({ closed, turns, onTurns }: { closed: boolean; turns: number; onTurns: () => void }) {
  const nav = useNav();
  const d = usePages((offset) => api.people.feed(offset), []);
  return (
    <>
      {turns > 0 && <div className="list"><LinkRow icon="film" text={tr('Твой ход в «Склейке»')} note={turns > 1 ? tr('Партий ждут: {0}', turns) : undefined} onClick={onTurns} /></div>}
      {closed && (
        <div className="card">
          <h2>{tr('Смотри вместе с другими')}</h2>
          <p className="note">{tr('Подписки, лента, лайки и ответы на рецензии. Сейчас тебя не видит никто, решаешь ты.')}</p>
          <div className="btns"><button className="btn btn-main" onClick={() => nav.push({ name: 'open' })}>{tr('Открыть профиль')}</button></div>
        </div>
      )}
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />)}
      {d.items?.length === 0 && <NoNews main={!closed} />}
      {d.items?.map((c) => <CardItem key={c.id} c={c} />)}
      {d.tail}
    </>
  );
}

// Лента пустая: сразу показываем, на кого подписаться
function NoNews({ main }: { main: boolean }) {
  const nav = useNav();
  const { invite } = useInvite();
  const near = useLoad(async () => (await api.people.find('')).items.filter((p) => !p.mine).slice(0, 5), []);
  const some = !!near.data?.length;
  return (
    <>
      <Empty title={tr('Пока тихо')}>
        <p className="note">{tr('Здесь будут записи тех, на кого ты подпишешься')}</p>
        <button className={`btn${some || !main ? '' : ' btn-main'}`} onClick={invite}>{tr('Позвать друга')}</button>
      </Empty>
      {some && (
        <>
          <Sec title={tr('Кого почитать')} link={tr('Все')} onClick={() => nav.push({ name: 'people' })} />
          <div className="list">{near.data!.map((p) => <PersonRow key={p.handle} p={p} />)}</div>
        </>
      )}
    </>
  );
}

function Play() {
  const nav = useNav();
  return (
    <>
      <QuizCard />
      <Games />
      <Sec title={tr('Что посмотреть вместе')} />
      <div className="list">
        <LinkRow icon="want" text={tr('Вдвоём')} note={tr('Что вы оба хотите посмотреть')} onClick={() => nav.push({ name: 'pair' })} />
      </div>
    </>
  );
}
