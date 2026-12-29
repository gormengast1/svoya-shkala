import { useState, type ReactNode } from 'react';
import { api, type DateCard, type DateForm, type DateMatch, type Goal18 } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useDraft } from '../draft.ts';
import { films, num, plural } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { openChat } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Bars } from '../ui/Bars.tsx';
import { Chip, LinkRow, Sec } from '../ui/Bits.tsx';
import { FilmTile } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Restored } from '../ui/Restored.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { Face, useAct } from './bits.tsx';
import { EventRow } from './Events.tsx';

const GOALS: [Goal18, string][] = [['talk', tr('Разговоры о кино')], ['friends', tr('Друзей')], ['book-club', tr('Книжный клуб')], ['relationship', tr('Отношения')]];
const goal = (g: Goal18) => GOALS.find(([k]) => k === g)![1];
const NEED = 30;

// Знакомства 18+. Сначала вкус: ни имени, ни фото, пока интерес не взаимный
export function Dating() {
  const nav = useNav();
  const { busy, act } = useAct();
  const d = useLoad(() => api.dating.me(), []);
  const met = useLoad(() => api.dating.matches(), []);
  if (!d.data) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />;
  const { need, status, profile } = d.data;
  const form = () => nav.push({ name: 'dateForm' });
  const n = met.data?.items.length ?? 0;
  const links = (
    <div className="list">
      {n > 0 && <LinkRow icon="users" text={tr('Взаимный интерес')} note={met.data!.items.map((m) => m.name).slice(0, 3).join(', ')} onClick={() => nav.push({ name: 'matches' })} />}
      <LinkRow icon="pencil" text={tr('Моя анкета')} note={status === 'pending' ? tr('На проверке') : status === 'paused' ? tr('На паузе') : status === 'rejected' ? tr('Нужно исправить') : undefined} onClick={form} />
    </div>
  );
  if (status === 'none') {
    return (
      <>
        <div className="card">
          <h2>{tr('Знакомства по вкусу, 18+')}</h2>
          <p className="t16">{tr('Сначала видно только вкус: сколько у вас общих фильмов и что вы оба любите. Имя и открытый дневник появятся, когда интерес взаимный, а фото и Telegram каждый открывает сам.')}</p>
          <p className="note">{tr('Анкету перед показом читает автор приложения. Удалить её можно в любой момент.')}</p>
          {need > 0 ? (
            <>
              <p className="m">{tr('Осталось оценить: {0}', films(need))}</p>
              <span className="pb" role="img" aria-label={tr('Оценено {0} из {1}', NEED - need, NEED)}><i style={{ width: `${((NEED - need) / NEED) * 100}%` }} /></span>
              <p className="note">{tr('Подбираем по оценкам, поэтому нужно хотя бы тридцать')}</p>
            </>
          ) : null}
          <div className="btns">{need > 0
            ? <button className="btn btn-main" onClick={() => nav.push({ name: 'quick', kind: 'film' })}>{tr('Оценить фильм')}</button>
            : <button className="btn btn-main" onClick={form}>{tr('Заполнить анкету')}</button>}</div>
        </div>
      </>
    );
  }
  if (status === 'pending') return <><Empty title={tr('Анкета на проверке')}><p className="note">{tr('Ответ придёт в бот. До него тебя никто не видит.')}</p></Empty>{links}</>;
  if (status === 'rejected') return <><Empty title={tr('Анкета не прошла проверку')}><p className="note">{tr('Чаще всего дело в тексте: ссылки, реклама, чужие контакты или грубость. Исправь и отправь ещё раз.')}</p><button className="btn btn-main" onClick={form}>{tr('Исправить анкету')}</button></Empty></>;
  if (status === 'paused') return <><Empty title={tr('Анкета на паузе')}><p className="note">{tr('Тебя не показываем, и новых анкет не будет. Взаимный интерес остаётся.')}</p><button className="btn btn-main" disabled={busy} onClick={() => void act(() => api.dating.save({ ...profile!, paused: false }))}>{tr('Вернуть анкету')}</button></Empty>{links}</>;
  return <><Cards />{links}</>;
}

function Cards() {
  const nav = useNav();
  const { busy, act } = useAct();
  const d = useLoad(() => api.dating.cards(), []);
  const [met, setMet] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  if (!d.data) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />;
  const c = d.data.items[0];
  const no = () => act(() => api.dating.answer(c!.id, false), tr('Больше не покажем. Человек об этом не узнает'), () => api.dating.undo(c!.id));
  const yes = () => act(async () => setMet((await api.dating.answer(c!.id, true)).mutual), undefined);
  return (
    <>
      {!c && (d.data.left
        ? <Empty title={tr('Новых анкет пока нет')}><p className="note">{tr('Показываем тех, с кем в дневниках есть хотя бы пять общих фильмов')}</p></Empty>
        : <Empty title={tr('На сегодня всё')}><p className="note">{tr('В день бывает не больше двенадцати анкет, новые будут завтра')}</p></Empty>)}
      {c && (
        <>
          <TasteCard key={c.id} c={c} more={<button className="ib edge" aria-label={tr('Пожаловаться или скрыть')} aria-haspopup="dialog" onClick={() => setReport(c.id)}><Icon name="more" /></button>} />
          <div className="btns">
            <button className="btn" disabled={busy} onClick={() => void no()}>{tr('Не показывать')}</button>
            <button className="btn btn-main" disabled={busy} onClick={() => void yes()}>{tr('Интересно')}</button>
          </div>
          <p className="note center">{tr('Об интересе человек узнает, только если он взаимный. Сегодня ещё: {0}', d.data.left)}</p>
        </>
      )}
      {met && (
        <Actions title={tr('Интерес взаимный')} onClose={() => setMet(false)} items={[
          { text: tr('Посмотреть, кто это'), icon: 'users', onClick: () => (setMet(false), nav.push({ name: 'matches' })) },
          { text: tr('Смотреть анкеты дальше'), icon: 'chevron', onClick: () => setMet(false) },
        ]}><p className="note">{tr('Теперь вы видите имена друг друга. Фото и Telegram откроешь, если захочешь.')}</p></Actions>
      )}
      {report && <Report id={report} onClose={() => setReport(null)} />}
    </>
  );
}

function TasteCard({ c, more }: { c: DateCard; more: ReactNode }) {
  return (
    <article className="card">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="col grow">
          <h2>{tr('Вкусы совпадают на {0}%', c.match)}</h2>
          <span className="note">{[tr('общих: {0}', films(c.common)), c.age != null && `${c.age} ${plural(c.age, 'год', 'года', 'лет')}`, c.district].filter(Boolean).join(' · ')}</span>
        </div>
        {more}
      </div>
      {c.phrase && <p className="t16" style={{ overflowWrap: 'anywhere' }}>{c.phrase}</p>}
      <p className="note">{tr('Ищет: {0}', c.lookingFor.map((g) => goal(g).toLowerCase()).join(', '))}</p>
      {c.event && <div className="list"><EventRow e={{ ...c.event }} note={tr('Вы оба собираетесь')} /></div>}
      {c.loved.length > 0 && (
        <>
          <b>{tr('Вы оба любите')}</b>
          <div className="grid four">{c.loved.slice(0, 4).map((w) => <FilmTile key={w.id} w={w} bare>{null}</FilmTile>)}</div>
        </>
      )}
      <b>{tr('Как ставит оценки')}</b>
      <Bars counts={c.scale} say={tr('Оценки этого человека')} />
    </article>
  );
}

function Report({ id, onClose, onDone }: { id: string; onClose: () => void; onDone?: () => void }) {
  const { act } = useAct();
  const send = (reason: 'rude' | 'spam' | 'other' | null) => () => void act(() => api.dating.report(id, reason), reason ? tr('Спасибо, посмотрим. Вы больше не видите друг друга') : tr('Вы больше не видите друг друга')).then((ok) => (onClose(), ok && onDone?.()));
  return (
    <Actions title={tr('Что не так?')} onClose={onClose} items={[
      { text: tr('Оскорбления'), icon: 'alert', onClick: send('rude') },
      { text: tr('Реклама или спам'), icon: 'alert', onClick: send('spam') },
      { text: tr('Другое'), icon: 'alert', onClick: send('other') },
      { text: tr('Просто заблокировать'), icon: 'lock', onClick: send(null) },
    ]}><p className="note">{tr('Человек сразу исчезнет для тебя, а ты для него')}</p></Actions>
  );
}

export function Matches() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.dating.matches(), []);
  return (
    <main className="screen">
      <h1>{tr('Взаимно')}</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {d.data?.items.length === 0 && <Empty title={tr('Пока никого')}><p className="note">{tr('Здесь будут те, с кем интерес взаимный')}</p></Empty>}
      {d.data?.items.map((m) => <MatchCard key={m.id} m={m} />)}
      {!!d.data?.items.length && <p className="note">{tr('Встречайтесь в людных местах. Деньги и коды из сообщений не отправляй никому.')}</p>}
    </main>
  );
}

function MatchCard({ m }: { m: DateMatch }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const [more, setMore] = useState<'menu' | 'part' | 'report' | null>(null);
  const gave = (p: { photo?: boolean; telegram?: boolean }) => void act(() => api.dating.share(m.id, p));
  return (
    <article className="card">
      <div className="row">
        <Face who={m} size={56} />
        <div className="col grow"><h2>{m.name}</h2>{m.phrase && <span className="note">{m.phrase}</span>}</div>
        <button className="ib" style={{ marginRight: -12 }} aria-label={tr('Ещё: {0}', m.name)} aria-haspopup="dialog" onClick={() => setMore('menu')}><Icon name="more" /></button>
      </div>
      {m.telegram ? <button className="btn btn-main" onClick={() => openChat(`https://t.me/${m.telegram}`)}>{tr('Написать в Telegram')}</button>
        : <p className="note">{tr('{0} пока не открывает свой Telegram', m.name)}</p>}
      <div className="chips wrap" role="group" aria-label={tr('Что видит {0}', m.name)}>
        <Chip on={m.gavePhoto} onClick={() => gave({ photo: !m.gavePhoto })}>{m.gavePhoto && <Icon name="check" size={16} />}{tr('Моё фото')}</Chip>
        <Chip on={m.gaveTelegram} onClick={() => gave({ telegram: !m.gaveTelegram })}>{m.gaveTelegram && <Icon name="check" size={16} />}{tr('Мой Telegram')}</Chip>
      </div>
      <p className="note">{m.gavePhoto || m.gaveTelegram ? tr('Отмеченное видит {0}. Можно закрыть обратно, но увиденное уже запомнили.', m.name) : tr('Нажми, что открыть. Пока видно только имя и открытый дневник.')}</p>
      {m.event && <div className="list"><EventRow e={{ ...m.event }} note={tr('Вы оба собираетесь')} /></div>}
      {m.handle && <button className="btn" disabled={busy} onClick={() => nav.push({ name: 'person', handle: m.handle! })}>{tr('Открыть дневник')}</button>}
      {more === 'menu' && <Actions title={m.name} onClose={() => setMore(null)} items={[
        { text: tr('Убрать из взаимных'), icon: 'close', onClick: () => setMore('part') },
        { text: tr('Пожаловаться'), icon: 'alert', onClick: () => setMore('report') },
      ]} />}
      {more === 'part' && (
        <Actions title={tr('Убрать из взаимных?')} onClose={() => setMore(null)} items={[
          { text: tr('Убрать'), icon: 'close', onClick: () => void act(() => api.dating.part(m.id), tr('Убрали')).then(() => setMore(null)) },
          { text: tr('Оставить'), icon: 'back', onClick: () => setMore(null) },
        ]}><p className="note">{tr('Имя, фото и Telegram закроются у вас обоих. Вернуть не получится.')}</p></Actions>
      )}
      {more === 'report' && <Report id={m.id} onClose={() => setMore(null)} />}
    </article>
  );
}

// ── Анкета ──
const EMPTY: DateForm = { lookingFor: [], phrase: '', birthYear: null, district: '', hideAge: false, hideDistrict: false, onlySameEvent: false, paused: false };
const PHRASE = 120;

export function DateEdit() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.dating.me(), []);
  if (!d.data) return <main className="screen"><h1>{tr('Анкета')}</h1>{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />}</main>;
  return <DateFields old={d.data.profile} status={d.data.status} />;
}

function DateFields({ old, status }: { old: DateForm | null; status: 'none' | 'pending' | 'rejected' | 'on' | 'paused' }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const form = useMiss();
  const [leave, setLeave] = useState(false);
  const d = useDraft('dating', JSON.stringify(old ? { ...old, phrase: old.phrase ?? '', district: old.district ?? '' } : EMPTY));
  const f = JSON.parse(d.text) as DateForm;
  const set = (p: Partial<DateForm>) => (form.ok(), d.set(JSON.stringify({ ...f, ...p })));
  const key = (x: DateForm) => JSON.stringify([[...x.lookingFor].sort(), x.phrase?.trim() ?? '', x.birthYear, x.district?.trim() ?? '']);
  const check = !old || status === 'rejected' || status === 'none' || key(old) !== key(f); // эти поля смотрит автор
  const year = new Date().getFullYear();
  async function save() {
    if (!form.need('goal', f.lookingFor.length > 0, tr('Отметь хотя бы одно'))) return;
    if (!form.need('year', !!f.birthYear && f.birthYear >= 1920 && f.birthYear <= year, tr('Напиши год рождения четырьмя цифрами'))) return;
    if (!form.need('year', year - f.birthYear! > 18, tr('Знакомства только с 18 лет'))) return;
    if (await act(() => api.dating.save({ ...f, phrase: f.phrase?.trim() || null, district: f.district?.trim() || null }), check ? tr('Анкета на проверке. Ответ придёт в бот') : tr('Сохранено'))) (d.done(), nav.pop());
  }
  useChrome({ back: nav.pop, main: { text: check ? tr('Отправить на проверку') : tr('Сохранить анкету'), progress: busy, onClick: () => void save() } });
  const flag = (k: 'hideAge' | 'hideDistrict' | 'onlySameEvent' | 'paused', text: string, note?: string) => (
    <button role="switch" aria-checked={f[k]} onClick={() => set({ [k]: !f[k] })}>
      <span className="grow"><span className="t16" style={{ display: 'block' }}>{text}</span>{note && <span className="note">{note}</span>}</span>
      <span className="m">{f[k] ? tr('Да') : tr('Нет')}</span>
    </button>
  );
  return (
    <main className="screen">
      <h1>{tr('Анкета')}</h1>
      <Restored on={!!old && d.restored} onReset={d.reset} />
      <div className="col">
        <span className="note" id="goal">{tr('Кого или что ищешь')}</span>
        <div className="chips wrap" role="group" aria-labelledby="goal" style={{ margin: 0 }} tabIndex={-1} {...form.bind('goal')}>
          {GOALS.map(([k, text]) => {
            const on = f.lookingFor.includes(k);
            return <Chip key={k} on={on} onClick={() => set({ lookingFor: on ? f.lookingFor.filter((x) => x !== k) : [...f.lookingFor, k] })}>{on && <Icon name="check" size={16} />}{text}</Chip>;
          })}
        </div>
        <Miss of={form} at="goal" />
      </div>
      <label className="col"><span className="note">{tr('Год рождения')}</span>
        <input className="fld" inputMode="numeric" autoComplete="bday-year" maxLength={4} value={f.birthYear ?? ''} onChange={(e) => set({ birthYear: Number(e.target.value.replace(/\D/g, '')) || null })} {...form.bind('year')} />
        <Miss of={form} at="year" />
      </label>
      <label className="col"><span className="note">{tr('Пара слов, если хочешь')}</span>
        <textarea className="fld" rows={3} maxLength={PHRASE} placeholder={tr('Например, какой фильм советуешь всем')} value={f.phrase ?? ''} onChange={(e) => set({ phrase: e.target.value })} />
        <span className="note">{tr('{0} из {1}. Без ссылок и контактов', num(f.phrase?.length ?? 0), PHRASE)}</span>
      </label>
      <label className="col"><span className="note">{tr('Район, если хочешь')}</span>
        <input className="fld" maxLength={60} autoComplete="off" value={f.district ?? ''} onChange={(e) => set({ district: e.target.value })} />
      </label>
      <div className="list">
        {flag('hideAge', tr('Скрыть возраст'))}
        {flag('hideDistrict', tr('Скрыть район'))}
        {flag('onlySameEvent', tr('Только с тех же показов'), tr('Видят и показываем лишь тех, кто идёт туда же'))}
        {(status === 'on' || status === 'paused') && flag('paused', tr('Пауза'), tr('Тебя не показываем, взаимные остаются'))}
      </div>
      <div className="card">
        <b>{tr('Что увидят другие')}</b>
        <p className="note">{tr('Процент совпадения, общие любимые фильмы, столбики оценок, текст, возраст и район, если не скрыть их. Имени и фото нет.')}</p>
        <b>{tr('Что увидит автор приложения')}</b>
        <p className="note">{tr('Имя, год рождения, район и текст. Это нужно, чтобы пропустить анкету.')}</p>
      </div>
      {status !== 'none' && <button className="btn" onClick={() => setLeave(true)}>{tr('Удалить анкету')}</button>}
      {leave && (
        <Actions title={tr('Удалить анкету?')} onClose={() => setLeave(false)} items={[
          { text: tr('Удалить анкету'), icon: 'trash', onClick: () => void act(() => api.dating.leave(), tr('Анкета удалена')).then((ok) => (setLeave(false), ok && (d.done(), nav.pop()))) },
          { text: tr('Оставить'), icon: 'back', onClick: () => setLeave(false) },
        ]}><p className="note">{tr('Сотрутся анкета, ответы и взаимные. Вернуть их не получится.')}</p></Actions>
      )}
    </main>
  );
}

