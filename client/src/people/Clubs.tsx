import { useState } from 'react';
import { api, type ClubForm, type ClubLite, type ClubPage, type Poll } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { useDraft } from '../draft.ts';
import { films, num, plural, rating } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { openChat } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Chips, LinkRow, Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Miss, useMiss } from '../ui/Miss.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Restored } from '../ui/Restored.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { useAct } from './bits.tsx';
import { clock, EventRow, Organize, Pals } from './Events.tsx';
import { FilmRow, keyOf, ours, PickFilm, type Picked } from './PickFilm.tsx';

const members = (n: number) => `${num(n)} ${plural(n, 'участник', 'участника', 'участников')}`;

function ClubRow({ c }: { c: ClubLite }) {
  const nav = useNav();
  return (
    <button onClick={() => nav.push({ name: 'club', id: c.id })}>
      {c.poster ? <Poster title="" path={c.poster} w={40} /> : <Icon name="users" />}
      <span className="grow">
        <b className="t16" style={{ display: 'block' }}>{c.name}</b>
        <span className="note">{c.next ? tr('{0}. Встреча: {1}', members(c.members), clock(c.next)) : members(c.members)}</span>
      </span>
      <Icon name="chevron" size={16} />
    </button>
  );
}

// Раздел «Клубы»: сначала свои
export function Clubs() {
  const nav = useNav();
  const [form, setForm] = useState(false);
  const d = useLoad(() => api.clubs.all(), [], 'clubs');
  if (!d.data) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />;
  const mine = d.data.items.filter((c) => c.joined);
  const rest = d.data.items.filter((c) => !c.joined);
  return (
    <>
      {mine.length > 0 && (
        <>
          <Sec title={tr('Твои клубы')} />
          <div className="list">{mine.map((c) => <ClubRow key={c.id} c={c} />)}</div>
          {rest.length > 0 && <Sec title={tr('Куда вступить')} />}
        </>
      )}
      {rest.length > 0 && <div className="list">{rest.map((c) => <ClubRow key={c.id} c={c} />)}</div>}
      {!d.data.items.length && <Empty title={tr('Клубов пока нет')}><p className="note">{tr('Клуб собирается на показы, вместе выбирает следующий фильм и видит, как его оценили')}</p></Empty>}
      <Organize club main={!d.data.items.length} onClub={() => setForm(true)} />
      {form && <ClubFields onClose={() => setForm(false)} onDone={(id) => nav.push({ name: 'club', id })} />}
    </>
  );
}

function ClubFields({ old, onClose, onDone }: { old?: ClubLite; onClose: () => void; onDone?: (id: string) => void }) {
  const { busy, act } = useAct();
  const form = useMiss();
  const d = useDraft(`club.${old?.id ?? 'new'}`, JSON.stringify({ name: old?.name ?? '', about: old?.about ?? '', chatUrl: old?.chatUrl ?? '' }));
  const f = JSON.parse(d.text) as ClubForm;
  const set = (p: Partial<ClubForm>) => (form.ok(), d.set(JSON.stringify({ ...f, ...p })));
  const chat = f.chatUrl.trim().replace(/^(http:\/\/)?(?=t\.me\/)|^@/, (m) => (m === '@' ? 'https://t.me/' : 'https://'));
  async function save() {
    if (!form.need('name', f.name.trim().length > 1, tr('Напиши название клуба'))) return;
    if (!form.need('chat', !chat || /^https:\/\/t\.me\/[\w+/-]+$/.test(chat), tr('Ссылка на группу начинается с https://t.me/'))) return;
    let id = old?.id ?? '';
    const b = { name: f.name.trim(), about: f.about.trim(), chatUrl: chat };
    if (await act(async () => {
      if (old) await api.clubs.edit(old.id, b);
      else id = (await api.clubs.create(b)).id;
    }, old ? tr('Сохранено') : tr('Клуб создан'))) (d.done(), onClose(), onDone?.(id));
  }
  useChrome({ back: onClose, main: { text: old ? tr('Сохранить клуб') : tr('Создать клуб'), progress: busy, onClick: () => void save() } });
  const head = old ? tr('Изменить клуб') : tr('Новый клуб');
  return (
    <Sheet label={head} onClose={onClose}>
      <SheetHead title={head} onClose={onClose} />
      <Restored on={!!old && d.restored} onReset={d.reset} />
      <label className="col"><span className="note">{tr('Название клуба')}</span>
        <input className="fld" value={f.name} maxLength={60} autoComplete="off" onChange={(e) => set({ name: e.target.value })} {...form.bind('name')} />
        <Miss of={form} at="name" />
      </label>
      <label className="col"><span className="note">{tr('О чём клуб')}</span>
        <textarea className="fld" rows={3} value={f.about} maxLength={600} onChange={(e) => set({ about: e.target.value })} />
      </label>
      <label className="col"><span className="note">{tr('Группа в Telegram, если есть')}</span>
        <input className="fld" value={f.chatUrl} maxLength={200} autoCapitalize="none" autoComplete="off" placeholder="https://t.me/" onChange={(e) => set({ chatUrl: e.target.value })} {...form.bind('chat')} />
        <Miss of={form} at="chat" />
      </label>
    </Sheet>
  );
}

export function Club({ id }: { id: string }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const [more, setMore] = useState(false);
  const [edit, setEdit] = useState(false);
  const d = useLoad(() => api.clubs.get(id), [id]);
  useChrome({ back: nav.pop });
  const c = d.data;
  if (!c) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />}</main>;
  const join = (on: boolean) => act(() => api.clubs.join(id, on), on ? undefined : tr('Ты больше не в клубе'), on ? undefined : () => api.clubs.join(id, true));
  return (
    <main className="screen">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="col grow"><h1>{c.name}</h1><p className="note">{members(c.members)}</p></div>
        {c.mine && <button className="ib" style={{ marginRight: -12 }} aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="more" /></button>}
      </div>
      {c.about && <p className="text">{c.about}</p>}
      <div className="btns">
        {!c.joined && <button className="btn btn-main" disabled={busy} onClick={() => void join(true)}>{tr('Вступить в клуб')}</button>}
        {c.joined && !c.mine && <button className="btn" disabled={busy} onClick={() => void join(false)}>{tr('Выйти из клуба')}</button>}
        {c.joined && c.chatUrl && <button className="btn" onClick={() => openChat(c.chatUrl!)}>{tr('Открыть группу')}</button>}
      </div>
      {!c.joined && <p className="note">{tr('Участники с открытым профилем видны всем, кто зашёл в клуб')}</p>}

      {c.poll && Date.parse(c.poll.endsAt) > Date.now() - 14 * 86_400_000 && <Vote p={c.poll} c={c} />}
      {c.mine && (!c.poll || c.poll.over) && <div className="list"><LinkRow icon="check" text={tr('Выбрать фильм голосованием')} note={tr('От трёх до пяти фильмов')} onClick={() => nav.push({ name: 'pollForm', id })} /></div>}

      <Sec title={tr('Встречи')} />
      {c.events.length > 0 ? <div className="list">{c.events.map((e) => <EventRow key={e.id} e={e} />)}</div> : <p className="note">{tr('Ближайших встреч нет')}</p>}
      {c.mine && <div className="list"><LinkRow icon="plus" text={tr('Добавить показ')} onClick={() => nav.push({ name: 'eventForm', club: id })} /></div>}

      {c.past.length > 0 && (
        <>
          <Sec title={tr('Уже смотрели')} />
          <div className="list">{c.past.map((e) => <EventRow key={e.id} e={e} note={e.mean == null ? undefined : tr('Средняя клуба {0}', rating(e.mean))} />)}</div>
        </>
      )}
      {c.people.length > 0 && (<><Sec title={tr('Участники')} /><Pals items={c.people} /></>)}

      {more && (
        <Actions title={c.name} onClose={() => setMore(false)} items={[
          { text: tr('Изменить клуб'), icon: 'pencil', onClick: () => (setMore(false), setEdit(true)) },
          { text: tr('Удалить клуб'), icon: 'trash', onClick: () => void act(() => api.clubs.remove(id), tr('Клуб удалён'), () => api.clubs.restore(id)).then((ok) => (setMore(false), ok && nav.pop())) },
        ]} />
      )}
      {edit && <ClubFields old={c} onClose={() => setEdit(false)} />}
    </main>
  );
}

// Голосование. Чужие голоса видны после своего, передумать можно до конца
function Vote({ p, c }: { p: Poll; c: ClubPage }) {
  const { busy, act } = useAct();
  const most = Math.max(...p.options.map((o) => o.n ?? 0));
  const shown = p.options.some((o) => o.n != null);
  return (
    <section className="card">
      <h2>{p.over ? tr('Итог голосования') : tr('Что смотрим дальше?')}</h2>
      {(!p.over || most > 0) && <div className="opts">
        {p.options.map((o) => {
          const on = p.my === o.id;
          return (
            <button key={o.id} aria-pressed={on} disabled={busy || p.over || !c.joined} onClick={() => void act(() => api.clubs.vote(p.id, on ? null : o.id))}>
              <Poster title={o.title} path={o.poster} w={32} />
              <span className="grow col">
                <span className="row" style={{ gap: 8 }}><b className="grow" lang={titleLang}>{o.title}</b>{on && <Icon name="check" size={20} />}{o.n != null && <span className="note">{o.n}</span>}</span>
                {o.n != null && <span className="pb" aria-hidden="true"><i style={{ width: `${p.total ? (o.n / p.total) * 100 : 0}%` }} /></span>}
              </span>
            </button>
          );
        })}
      </div>}
      <p className="note">
        {p.over ? (most ? tr('Проголосовали: {0}', num(p.total)) : tr('Никто не проголосовал'))
          : !c.joined ? tr('Голосуют участники клуба')
            : shown ? tr('Проголосовали: {0}. До {1}', num(p.total), clock(p.endsAt)) : tr('Чужие голоса увидишь после своего. До {0}', clock(p.endsAt))}
      </p>
      {c.mine && !p.over && <button className="btn" disabled={busy} onClick={() => void act(() => api.clubs.closePoll(p.id))}>{tr('Подвести итог сейчас')}</button>}
    </section>
  );
}

const DAYS = [['3', tr('3 дня')], ['7', tr('Неделя')], ['14', tr('2 недели')]] as const;
export function PollNew({ id }: { id: string }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const form = useMiss();
  const [q, setQ] = useState('');
  const [days, setDays] = useState('7');
  const d = useDraft(`poll.${id}`, '[]');
  const list = JSON.parse(d.text) as Picked[];
  const put = (l: Picked[]) => (form.ok(), d.set(JSON.stringify(l)));
  async function save() {
    if (!form.need('films', list.length >= 3, tr('Добавь ещё фильмы: нужно от трёх до пяти'))) return;
    if (await act(async () => api.clubs.poll(id, await Promise.all(list.map(ours)), Number(days)), tr('Голосование началось, участники получат сообщение'))) (d.done(), nav.pop());
  }
  useChrome({ back: nav.pop, main: { text: tr('Начать голосование'), progress: busy, onClick: () => void save() } });
  return (
    <main className="screen">
      <h1>{tr('Голосование')}</h1>
      <p className="note">{tr('Выбери от трёх до пяти фильмов. Сейчас: {0}', films(list.length))}</p>
      {list.length > 0 && <div className="list">{list.map((w) => <FilmRow key={keyOf(w)} w={w} icon="close" onClick={() => put(list.filter((x) => x !== w))} />)}</div>}
      <Miss of={form} at="films" />
      {list.length < 5 && <PickFilm text={q} setText={setQ} label={tr('Добавить фильм')} taken={list} onPick={(w) => (setQ(''), put([...list, w]))} />}
      <h2 className="lbl">{tr('Сколько ждать голосов')}</h2>
      <Chips label={tr('Сколько ждать голосов')} wrap value={days as '7'} options={DAYS} onChange={setDays} />
    </main>
  );
}
