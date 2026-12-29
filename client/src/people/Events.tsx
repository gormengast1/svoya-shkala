import { useState } from 'react';
import { api, type EventForm, type EventLite, type Rsvp, type Who } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { draft, useDraft } from '../draft.ts';
import { longDate, num, today, WEEK, weekday } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { openLink } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Chip, LinkRow, Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Restored } from '../ui/Restored.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { Face, useAct } from './bits.tsx';
import { keyOf, ours, PickFilm, type Picked } from './PickFilm.tsx';

// Показы живые, поэтому время всегда ташкентское, где бы ни был телефон. Перевода часов там нет
const HERE = 5 * 3600_000;
const here = (at: string) => new Date(Date.parse(at) + HERE).toISOString();
export const dayOf = (at: string) => here(at).slice(0, 10);
const timeOf = (at: string) => here(at).slice(11, 16);
const dayName = (iso: string) => (iso === today() ? tr('Сегодня') : `${WEEK[weekday(iso)]}, ${longDate(iso)}`);
export const clock = (at: string) => `${dayName(dayOf(at))}, ${timeOf(at)}`;

export function EventRow({ e, note }: { e: Pick<EventLite, 'id' | 'title' | 'startsAt' | 'place'> & Partial<EventLite>; note?: string }) {
  const nav = useNav();
  const my = e.my === 'going' ? tr('ты идёшь') : e.my === 'want' ? tr('хочешь пойти') : null;
  return (
    <button onClick={() => nav.push({ name: 'event', id: e.id })}>
      {e.workId ? <Poster title={e.film ?? e.title} path={e.poster ?? null} w={40} /> : <Icon name="ticket" />}
      <span className="grow">
        <b className="t16" style={{ display: 'block' }}>{e.title}</b>
        <span className="note" style={{ display: 'block' }}>{clock(e.startsAt)}{my && `, ${my}`}</span>
        <span className="note">{note ?? e.place}</span>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
}

// Был на показе: сразу лист записи с датой показа и отметкой «В зале»
export function useWent() {
  const nav = useNav();
  const { busy, act } = useAct();
  const say = async (e: EventLite, status: Rsvp) => {
    if (!(await act(() => api.events.rsvp(e.id, status)))) return;
    if (status !== 'attended' || !e.workId) return;
    draft.set(`log.${e.workId}`, JSON.stringify({ day: today(), date: dayOf(e.startsAt), value: null, inCinema: true, rewatch: null, liked: false, spoiler: false, hidden: false }));
    nav.log(e.workId);
  };
  return { busy, say };
}

function Asked({ e }: { e: EventLite }) {
  const { busy, say } = useWent();
  return (
    <div className="card">
      <h2>{tr('Удалось сходить на «{0}»?', e.title)}</h2>
      <p className="note">{clock(e.startsAt)}</p>
      <div className="btns">
        <button className="btn" disabled={busy} onClick={() => void say(e, 'missed')}>{tr('Не вышло')}</button>
        <button className="btn" disabled={busy} onClick={() => void say(e, 'attended')}>{e.workId ? tr('Да, записать') : tr('Да')}</button>
      </div>
    </div>
  );
}

// Раздел «Показы»: что будет и куда я иду
export function Events() {
  const nav = useNav();
  const d = useLoad(() => api.events.all(), [], 'events');
  if (!d.data) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />;
  const { items, ask } = d.data;
  const mine = items.filter((e) => e.my === 'going' || e.my === 'want');
  const rest = items.filter((e) => !mine.includes(e));
  return (
    <>
      <div className="list"><LinkRow icon="ticket" text={tr('Сегодня в кинотеатрах')} note={tr('Фильмы и сеансы в Ташкенте')} onClick={() => nav.push({ name: 'cinema' })} /></div>
      {ask.map((e) => <Asked key={e.id} e={e} />)}
      {mine.length > 0 && (
        <>
          <Sec title={tr('Твои планы')} />
          <div className="list">{mine.map((e) => <EventRow key={e.id} e={e} />)}</div>
          {rest.length > 0 && <Sec title={tr('Ещё показы')} />}
        </>
      )}
      {rest.length > 0 && <div className="list">{rest.map((e) => <EventRow key={e.id} e={e} />)}</div>}
      {!items.length && <Empty title={tr('Показов пока нет')}><p className="note">{tr('Здесь будут живые показы: где, когда и кто ещё идёт')}</p></Empty>}
      <Organize main={!items.length} />
    </>
  );
}

// Провести свой показ или завести клуб может организатор, его пускает автор приложения
export function Organize({ main = false, club = false, onClub }: { main?: boolean; club?: boolean; onClub?: () => void }) {
  const nav = useNav();
  const d = useLoad(() => api.events.organizer(), [], 'organizer');
  const [ask, setAsk] = useState(false);
  if (!d.data) return null;
  const { can, asked } = d.data;
  const text = club ? tr('Создать клуб') : tr('Добавить показ');
  if (can) return main ? <button className="btn btn-main" onClick={() => (club ? onClub?.() : nav.push({ name: 'eventForm' }))}>{text}</button> : <div className="list"><LinkRow icon="plus" text={text} onClick={() => (club ? onClub?.() : nav.push({ name: 'eventForm' }))} /></div>;
  if (asked === 'pending') return <p className="note center">{tr('Заявка организатора на проверке. Ответ придёт в бот')}</p>;
  return (
    <>
      <div className="list"><LinkRow icon="ticket" text={tr('Стать организатором')} note={tr('Чтобы проводить показы и вести клуб')} onClick={() => setAsk(true)} /></div>
      {ask && <AskOrganizer onClose={() => setAsk(false)} />}
    </>
  );
}

function AskOrganizer({ onClose }: { onClose: () => void }) {
  const { busy, act } = useAct();
  const d = useDraft('organizer');
  const form = useMiss();
  const send = async () => {
    if (!form.need('about', d.text.trim().length >= 10, tr('Расскажи хотя бы в одном предложении'))) return;
    if (await act(() => api.events.askOrganizer(d.text.trim()), tr('Заявка отправлена. Ответ придёт в бот'))) (d.done(), onClose());
  };
  useChrome({ back: onClose, main: { text: tr('Отправить заявку'), progress: busy, onClick: () => void send() } });
  const label = tr('Что и где хочешь проводить');
  return (
    <Sheet label={tr('Стать организатором')} onClose={onClose}>
      <SheetHead title={tr('Стать организатором')} note={tr('Заявку читает автор приложения')} onClose={onClose} />
      <label className="col"><span className="note">{label}</span>
        <textarea className="fld" rows={4} maxLength={600} placeholder={tr('Например, показы по пятницам в кафе')} value={d.text} onChange={(e) => (form.ok(), d.set(e.target.value))} {...form.bind('about')} />
        <Miss of={form} at="about" />
      </label>
    </Sheet>
  );
}

export function Pals({ items }: { items: Who[] }) {
  const nav = useNav();
  return (
    <div className="rail">
      {items.map((p) => (
        <button key={p.handle} className="pal" onClick={() => nav.push({ name: 'person', handle: p.handle })}><Face who={p} size={56} /><span className="ell">{p.name}</span></button>
      ))}
    </div>
  );
}

export function EventPage({ id }: { id: string }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const went = useWent();
  const [cancel, setCancel] = useState(false);
  const d = useLoad(() => api.events.get(id), [id]);
  const e = d.data;
  useChrome({ back: nav.pop });
  if (!e) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />}</main>;
  const off = e.status !== 'published';
  const started = Date.parse(e.startsAt) < Date.now();
  const set = (status: Rsvp | null, done?: string) => act(() => api.events.rsvp(id, status), done, () => api.events.rsvp(id, e.my));
  const people = e.people.length;
  return (
    <main className="screen">
      <header className="top">
        {e.workId && <Poster title={e.film ?? e.title} path={e.poster} w={88} />}
        <div className="col grow">
          <h1>{e.title}</h1>
          <b className="t16">{clock(e.startsAt)}</b>
          <span className="t16">{e.place}</span>
          <span className="note">{e.price ?? tr('Цена не указана')}</span>
        </div>
      </header>

      {off ? <div className="card" role="status"><h2>{tr('Показ отменили')}</h2></div>
        : started && e.my === 'going' ? <Asked e={e} />
          : started && e.my === 'attended' ? <p className="note">{tr('Ты ходил на этот показ')}</p>
            : started ? <p className="note">{tr('Показ уже прошёл')}</p>
              : (
                <>
                  <div className="btns">
                    {e.my !== 'going' && <button className="btn" aria-pressed={e.my === 'want'} disabled={busy} onClick={() => void set(e.my === 'want' ? null : 'want', e.my === 'want' ? tr('Убрали из планов') : tr('В твоих планах'))}>{e.my === 'want' ? tr('Убрать из планов') : tr('Хочу пойти')}</button>}
                    <button className={`btn${e.my === 'going' ? '' : ' btn-main'}`} disabled={busy} onClick={() => void set(e.my === 'going' ? null : 'going', e.my === 'going' ? tr('Убрали из планов') : tr('Записали. Бот напомнит о показе'))}>{e.my === 'going' ? tr('Не пойду') : tr('Иду')}</button>
                  </div>
                  <p className="note">{e.my === 'going' ? tr('Ты идёшь. Те, кто тоже идёт, видят твой открытый профиль.') : tr('После «Иду» тебя увидят те, кто тоже идёт, а ты увидишь их. Остальным видно только число.')}</p>
                </>
              )}

      {e.note && <p className="text">{e.note}</p>}

      {(e.going > 0 || e.want > 0) && (
        <>
          <Sec title={started ? tr('Кто ходил') : tr('Кто идёт')} />
          <p className="note">{[e.going > 0 && tr('идут: {0}', num(e.going)), e.want > 0 && tr('хотят: {0}', num(e.want))].filter(Boolean).join(', ')}</p>
          {people > 0 && <Pals items={e.people} />}
        </>
      )}
      {(e.workId || e.clubId || e.url) && (
        <div className="list">
          {e.workId && <LinkRow icon="film" text={e.film ?? tr('Фильм')} note={e.year ? String(e.year) : undefined} onClick={() => nav.push({ name: 'film', id: e.workId! })} />}
          {e.clubId && <LinkRow icon="users" text={e.club!} note={tr('Клуб')} onClick={() => nav.push({ name: 'club', id: e.clubId! })} />}
          {e.url && !off && !started && <LinkRow icon="ticket" text={tr('Билеты и подробности')} note={new URL(e.url).host} onClick={() => openLink(e.url!)} />}
        </div>
      )}
      {e.mine && !off && !started && (
        <div className="btns">
          <button className="btn" onClick={() => setCancel(true)}>{tr('Отменить показ')}</button>
          <button className="btn" onClick={() => nav.push({ name: 'eventForm', id })}>{tr('Изменить показ')}</button>
        </div>
      )}
      {went.busy && <span className="sr" role="status">{tr('Сохраняем')}</span>}
      {cancel && (
        <Actions title={tr('Отменить показ?')} onClose={() => setCancel(false)} items={[
          { text: tr('Отменить и написать всем'), icon: 'close', onClick: () => void act(() => api.events.cancel(id), tr('Показ отменён')).then(() => setCancel(false)) },
          { text: tr('Оставить'), icon: 'back', onClick: () => setCancel(false) },
        ]}>
          <p className="note">{tr('Бот сразу напишет всем, кто собирался. Вернуть показ будет нельзя.')}</p>
        </Actions>
      )}
    </main>
  );
}

// ── Организатору ──
interface Draft { film: Picked | null; title: string; place: string; day: string; time: string; price: string; url: string; note: string; club: string }

export function EventEdit({ id, club }: { id?: string; club?: string }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(async () => ({ old: id ? await api.events.get(id) : null, clubs: (await api.clubs.all()).items.filter((c) => c.mine) }), [id]);
  if (!d.data) return <main className="screen"><h1>{id ? tr('Изменить показ') : tr('Новый показ')}</h1>{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />}</main>;
  return <EventFields id={id} old={d.data.old} clubs={d.data.clubs} club={club} />;
}

function EventFields({ id, old, clubs, club }: { id?: string; old: EventLite | null; clubs: { id: string; name: string }[]; club?: string }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const form = useMiss();
  const first: Draft = old
    ? { film: old.workId ? { id: old.workId, title: old.film ?? old.title, year: old.year, poster: old.poster } : null, title: old.title, place: old.place, day: dayOf(old.startsAt), time: timeOf(old.startsAt), price: old.price ?? '', url: old.url ?? '', note: old.note ?? '', club: old.clubId ?? '' }
    : { film: null, title: '', place: '', day: '', time: '19:00', price: '', url: '', note: '', club: club ?? '' };
  const d = useDraft(`event.${id ?? 'new'}`, JSON.stringify(first));
  const f = JSON.parse(d.text) as Draft;
  const set = (p: Partial<Draft>) => (form.ok(), d.set(JSON.stringify({ ...f, ...p })));
  const [q, setQ] = useState('');
  const at = f.day && f.time ? Date.parse(`${f.day}T${f.time}:00+05:00`) : NaN;
  const url = f.url.trim() && !/^https?:\/\//.test(f.url.trim()) ? `https://${f.url.trim()}` : f.url.trim();

  async function save() {
    if (!form.need('title', !!f.title.trim(), tr('Напиши название показа'))) return;
    if (!form.need('day', !Number.isNaN(at), tr('Выбери день и время'))) return;
    if (!form.need('day', at > Date.now(), tr('Это время уже прошло. Выбери другое'))) return;
    if (!form.need('place', !!f.place.trim(), tr('Напиши, куда приходить'))) return;
    if (!form.need('url', !url || /^https:\/\/[^\s/]+\.[^\s]+$/.test(url), tr('Ссылка должна начинаться с https://'))) return;
    const ok = await act(async () => {
      const b: EventForm = { title: f.title.trim(), workId: f.film ? await ours(f.film) : null, clubId: f.club || null, place: f.place.trim(), startsAt: new Date(at).toISOString(), price: f.price.trim(), url: url || null, note: f.note.trim() };
      const e = id ? await api.events.edit(id, b) : await api.events.create(b);
      d.done();
      nav.pop();
      if (!id) nav.push({ name: 'event', id: e.id });
    }, id ? tr('Сохранено') : tr('Показ добавлен'));
    return ok;
  }
  useChrome({ back: nav.pop, main: { text: id ? tr('Сохранить показ') : tr('Добавить показ'), progress: busy, onClick: () => void save() } });
  const moved = !!old && (f.day !== dayOf(old.startsAt) || f.time !== timeOf(old.startsAt) || f.place.trim() !== old.place);
  return (
    <main className="screen">
      <h1>{id ? tr('Изменить показ') : tr('Новый показ')}</h1>
      <Restored on={d.restored} onReset={d.reset} />
      <h2 className="lbl">{tr('Фильм, если уже известен')}</h2>
      {f.film ? (
        <div className="list"><div key={keyOf(f.film)}>
          <Poster title={f.film.title} path={f.film.poster} w={40} />
          <span className="grow"><b className="t16" lang={titleLang} style={{ display: 'block' }}>{f.film.title}</b><span className="note">{f.film.year}</span></span>
          <button className="ib" style={{ marginRight: -12 }} aria-label={tr('Убрать фильм')} onClick={() => set({ film: null })}><Icon name="close" /></button>
        </div></div>
      ) : <PickFilm text={q} setText={setQ} label={tr('Название фильма')} onPick={(w) => (setQ(''), set({ film: w, title: f.title.trim() || w.title }))} />}
      <label className="col"><span className="note">{tr('Название показа')}</span>
        <input className="fld" value={f.title} maxLength={120} autoComplete="off" onChange={(e) => set({ title: e.target.value })} {...form.bind('title')} />
        <Miss of={form} at="title" />
      </label>
      <div className="col">
        <div className="btns">
          <label className="col grow" style={{ flexBasis: '9rem' }}><span className="note">{tr('День')}</span><input className="fld" type="date" min={today()} value={f.day} onChange={(e) => set({ day: e.target.value })} {...form.bind('day')} /></label>
          <label className="col grow" style={{ flexBasis: '7rem' }}><span className="note">{tr('Начало по Ташкенту')}</span><input className="fld" type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} /></label>
        </div>
        <Miss of={form} at="day" />
      </div>
      <label className="col"><span className="note">{tr('Где')}</span>
        <input className="fld" value={f.place} maxLength={160} autoComplete="off" placeholder={tr('Место и адрес')} onChange={(e) => set({ place: e.target.value })} {...form.bind('place')} />
        <Miss of={form} at="place" />
      </label>
      <label className="col"><span className="note">{tr('Цена, если есть')}</span>
        <input className="fld" value={f.price} maxLength={60} autoComplete="off" placeholder={tr('Бесплатно или 40 000 сум')} onChange={(e) => set({ price: e.target.value })} />
      </label>
      <label className="col"><span className="note">{tr('Ссылка на билеты или запись')}</span>
        <input className="fld" type="url" inputMode="url" autoCapitalize="none" value={f.url} maxLength={300} placeholder="https://" onChange={(e) => set({ url: e.target.value })} {...form.bind('url')} />
        <Miss of={form} at="url" />
      </label>
      <label className="col"><span className="note">{tr('Что ещё важно знать')}</span>
        <textarea className="fld" rows={3} maxLength={600} value={f.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      {clubs.length > 0 && (
        <>
          <h2 className="lbl">{tr('Показ клуба')}</h2>
          <div className="chips wrap" role="group" aria-label={tr('Показ клуба')}>
            <Chip on={!f.club} onClick={() => set({ club: '' })}>{tr('Без клуба')}</Chip>
            {clubs.map((c) => <Chip key={c.id} on={f.club === c.id} onClick={() => set({ club: c.id })}>{c.name}</Chip>)}
          </div>
        </>
      )}
      {moved && old.going + old.want > 0 && <p className="note">{tr('Изменились время или место: бот напишет всем, кто собирался')}</p>}
      <p className="note">{tr('Деньги через приложение не идут: билеты и оплата у тебя по ссылке или на месте')}</p>
    </main>
  );
}
