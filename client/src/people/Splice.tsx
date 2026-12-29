import { useEffect, useState } from 'react';
import { api, type SpliceGame, type SpliceJob, type SpliceLite, type SpliceMove, type TmdbLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { films } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useParam } from '../place.ts';
import { bump, useLoad } from '../store.ts';
import { haptic, shareLink } from '../tg.ts';
import { Actions } from '../ui/Actions.tsx';
import { Chip, LinkRow, Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useAct } from './bits.tsx';
import { clock } from './Events.tsx';
import { PickFilm, type Picked } from './PickFilm.tsx';

const JOB: Record<SpliceJob, string> = { cast: tr('в ролях'), director: tr('режиссёр'), writer: tr('сценарий'), camera: tr('оператор'), music: tr('музыка') };
const invite = (link: string) => shareLink(link, tr('Сыграем в «Склейку»? Называем фильмы по очереди, у соседних общий человек'));

export function GameRow({ g }: { g: SpliceLite }) {
  const nav = useNav();
  return (
    <button onClick={() => nav.push({ name: 'splice', code: g.code })}>
      <Poster title={g.last.title} path={g.last.poster} w={40} />
      <span className="grow">
        <b className="t16" style={{ display: 'block' }}>{g.name ?? tr('Ждём второго')}</b>
        <span className="note">{g.state === 'waiting' ? tr('Ссылка отправлена') : g.state === 'done' ? tr('Собрали: {0}', films(g.n)) : g.turn ? tr('Твой ход. Последний фильм: «{0}»', g.last.title) : tr('Ждём ответ на «{0}»', g.last.title)}</span>
      </span>
      {g.turn && <i className="dot" role="img" aria-label={tr('Твой ход')} />}
      <Icon name="chevron" size={16} />
    </button>
  );
}

// Во вкладке «Игры»: начатые партии и вход в новую
export function Games() {
  const nav = useNav();
  const [all, setAll] = useState(false);
  const d = useLoad(() => api.splices.mine(), [], 'splices');
  const live = d.data?.items.filter((g) => g.state !== 'done') ?? [];
  const old = d.data?.items.filter((g) => g.state === 'done') ?? [];
  return (
    <>
      <Sec title={tr('Склейка')} />
      <p className="note">{tr('Называете фильмы по очереди. У соседних должен быть общий человек: режиссёр, актёр, сценарист, оператор или композитор.')}</p>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={2} />)}
      {d.data && (
        <div className="list">
          {live.map((g) => <GameRow key={g.code} g={g} />)}
          <LinkRow icon="plus" text={tr('Начать партию')} note={live.length || old.length ? undefined : tr('С другом по подпискам или по ссылке')} onClick={() => nav.push({ name: 'spliceNew' })} />
          {all && old.map((g) => <GameRow key={g.code} g={g} />)}
        </div>
      )}
      {old.length > 0 && !all && <button className="lk yr-more" onClick={() => setAll(true)}>{tr('Законченные партии: {0}', old.length)}</button>}
    </>
  );
}

export function SpliceNew() {
  const nav = useNav();
  const { busy, act } = useAct();
  const [who, setWho] = useParam<string>('who', '');
  const [q, setQ] = useParam<string>('q', '');
  const d = useLoad(async () => {
    const [rivals, mine] = await Promise.all([api.splices.rivals(), api.diary({ limit: 40 })]);
    const seen = new Map(mine.items.filter((e) => (e.kind ?? 'film') === 'film').map((e) => [e.workId, e.title]));
    return { rivals: rivals.items, titles: [...seen.values()].slice(0, 6) };
  }, []);
  useChrome({ back: nav.pop });
  const rival = d.data?.rivals.find((r) => r.handle === who);
  const start = (w: Picked) => act(async () => {
    const g = await api.splices.start(w.tmdbId!, rival?.handle);
    nav.pop();
    nav.push({ name: 'splice', code: g.code });
    if (g.link) invite(g.link);
  });
  return (
    <main className="screen">
      <h1>{tr('Новая партия')}</h1>
      <p className="t16">{tr('Назови первый фильм, дальше ходите по очереди. Один человек склеивает фильмы не больше трёх раз, фильм бывает в партии один раз.')}</p>
      {!!d.data?.rivals.length && (
        <>
          <h2 className="lbl">{tr('С кем')}</h2>
          <div className="chips wrap" role="group" aria-label={tr('С кем')}>
            <Chip on={!rival} onClick={() => setWho('')}>{tr('По ссылке')}</Chip>
            {d.data.rivals.map((r) => <Chip key={r.handle} on={rival === r} onClick={() => setWho(r.handle)}>{r.name}</Chip>)}
          </div>
        </>
      )}
      <h2 className="lbl">{tr('С какого фильма')}</h2>
      <PickFilm text={q} setText={setQ} label={tr('Первый фильм')} busy={busy} onPick={(w) => void start(w)}>
        {!!d.data?.titles.length && (
          <div className="chips wrap" role="group" aria-label={tr('Из дневника')}>
            {d.data.titles.map((t) => <button key={t} type="button" className="chip" onClick={() => setQ(t)}><span lang={titleLang} className="ell">{t}</span></button>)}
          </div>
        )}
      </PickFilm>
      <p className="note">{rival ? tr('{0} получит сообщение от бота', rival.name) : tr('Выберешь фильм, и откроется окно Telegram: кому отправить ссылку')}</p>
    </main>
  );
}

const WAIT = 10_000;
export function Splice({ code }: { code: string }) {
  const nav = useNav();
  const toast = useToast();
  const { busy, act } = useAct();
  const d = useLoad(() => api.splices.get(code), [code]);
  const [fresh, setFresh] = useState<SpliceGame | null>(null);
  const [q, setQ] = useParam<string>('q', '');
  const [miss, setMiss] = useState<{ title: string; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  useEffect(() => setFresh(null), [d.data]);
  const g = fresh ?? d.data;
  useChrome({ back: nav.pop });

  // ждём другого: заглядываем, пока экран открыт
  const waiting = g?.state === 'waiting' || (g?.state === 'playing' && !g.myTurn);
  useEffect(() => {
    if (!waiting || d.loading) return;
    const t = window.setTimeout(() => !document.hidden && d.reload(), WAIT);
    const back = () => !document.hidden && d.reload();
    document.addEventListener('visibilitychange', back);
    return () => (window.clearTimeout(t), document.removeEventListener('visibilitychange', back));
  }, [waiting, d.loading, d.reload]);

  async function move(w: Picked) {
    setSending(true);
    setMiss(null);
    try {
      setFresh(await api.splices.move(code, w.tmdbId!));
      setQ('');
      haptic.ok();
      bump();
    } catch (e) {
      haptic.fail();
      setMiss({ title: w.title, text: e instanceof Error ? e.message : tr('Не получилось') });
    } finally {
      setSending(false);
    }
  }
  if (!g) return <main className="screen"><h1>{tr('Склейка')}</h1>{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />}</main>;
  const last = g.moves.at(-1)!;
  const unseen = g.moves.filter((m) => !m.seen);
  return (
    <main className="screen">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="col grow">
          <h1>{tr('Склейка')}</h1>
          {g.name && <p className="note">{tr('Ты и {0}. Фильмов: {1}', g.name, g.moves.length)}</p>}
        </div>
        {(g.state === 'playing' || g.state === 'waiting') && <button className="ib" style={{ marginRight: -12 }} aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setEnding(true)}><Icon name="more" /></button>}
      </div>

      {g.state === 'waiting' && (
        <div className="card">
          <h2>{tr('Ждём второго')}</h2>
          <p className="note">{tr('Экран обновится сам. Если закроешь, бот напишет, когда по ссылке придут.')}</p>
          {g.link && <div className="btns"><button className="btn btn-main" onClick={() => invite(g.link!)}>{tr('Отправить ссылку')}</button></div>}
        </div>
      )}
      {g.state === 'invited' && (
        <div className="card">
          <h2>{tr('{0} зовёт в «Склейку»', g.name ?? '')}</h2>
          <p className="note">{tr('Называете фильмы по очереди. У соседних должен быть общий человек: режиссёр, актёр, сценарист, оператор или композитор.')}</p>
          <div className="btns"><button className="btn btn-main" disabled={busy} onClick={() => void act(async () => setFresh(await api.splices.join(code)))}>{tr('Играть')}</button></div>
        </div>
      )}
      {g.state === 'playing' && !g.myTurn && (
        <div className="card" role="status">
          <h2>{tr('Сейчас ходит {0}', g.name ?? '')}</h2>
          <p className="note">{tr('Бот напишет, когда будет твой ход. Ждём до {0}, потом партия закроется сама.', clock(g.until))}</p>
        </div>
      )}
      {g.myTurn && (
        <>
          <h2>{tr('Что идёт за фильмом «{0}»?', last.title)}</h2>
          <PickFilm text={q} setText={(s) => (setMiss(null), setQ(s))} label={tr('Следующий фильм')} busy={sending} taken={g.moves} miss={miss && <p className="miss" role="alert" style={{ marginTop: -12 }}><Icon name="alert" size={16} /><span>«{miss.title}». {miss.text}</span></p>} onPick={(w) => void move(w)}>
            {g.hinted ? <Hinted items={g.hinted} busy={sending} onPick={move} /> : g.hint && (
              <button className="btn" disabled={busy} onClick={() => void act(async () => setFresh(await api.splices.hint(code)))}>{tr('Взять подсказку')}</button>
            )}
          </PickFilm>
          <p className="note">{g.hint && !g.hinted ? tr('Подсказка одна на партию: до трёх подходящих фильмов из твоего дневника. Ход ждём до {0}.', clock(g.until)) : tr('Ход ждём до {0}', clock(g.until))}</p>
        </>
      )}
      {g.state === 'done' && (
        <div className="card">
          <h2>{tr('Партия закончена')}</h2>
          <p className="note">{g.closed === 'quiet' ? tr('Три дня без хода, партия закрылась сама. Собрали: {0}.', films(g.moves.length)) : tr('Проигравших нет. Собрали: {0}.', films(g.moves.length))}</p>
          <div className="btns"><button className="btn btn-main" onClick={() => nav.push({ name: 'spliceNew' })}>{tr('Начать новую')}</button></div>
        </div>
      )}
      {g.state === 'done' && unseen.length > 0 && <Unseen items={unseen} />}

      <Strip g={g} />

      {ending && (
        <Actions title={g.state === 'waiting' ? tr('Отменить партию?') : tr('Закончить партию?')} onClose={() => setEnding(false)} items={[
          { text: g.state === 'waiting' ? tr('Отменить партию') : tr('Закончить партию'), icon: 'close', onClick: () => void act(() => api.splices.end(code)).then((ok) => {
            setEnding(false);
            if (ok && g.state === 'waiting') (toast({ text: tr('Партия отменена') }), nav.pop());
          }) },
          { text: tr('Оставить'), icon: 'back', onClick: () => setEnding(false) },
        ]}>
          <p className="note">{g.state === 'waiting' ? tr('Ссылка перестанет работать') : tr('Продолжить её уже не получится. Собранная плёнка останется у вас обоих.')}</p>
        </Actions>
      )}
    </main>
  );
}

function Hinted({ items, busy, onPick }: { items: TmdbLite[]; busy: boolean; onPick: (w: TmdbLite) => Promise<void> }) {
  return (
    <div className="chips wrap" role="group" aria-label={tr('Подсказка')}>
      {items.map((w) => <button key={w.tmdbId} type="button" className="chip" disabled={busy} onClick={() => void onPick(w)}><span lang={titleLang} className="ell">{w.title}</span></button>)}
    </div>
  );
}

// Плёнка: сверху последний кадр, между кадрами скотч с именем того, кто их склеил
function Strip({ g }: { g: SpliceGame }) {
  const nav = useNav();
  const { busy, act } = useAct();
  const open = (m: SpliceMove) => act(async () => nav.push({ name: 'film', id: (await api.addTmdb(m.tmdbId)).id }));
  return (
    <ol className="film" aria-label={tr('Плёнка партии, сверху последний фильм')}>
      {[...g.moves].reverse().map((m) => (
        <li key={m.tmdbId}>
          <button disabled={busy} onClick={() => void open(m)}>
            <Poster title={m.title} path={m.poster} w={56} />
            <span className="grow">
              <b className="t16" lang={titleLang} style={{ display: 'block' }}>{m.title}</b>
              <span>{[m.year, m.mine ? tr('твой ход') : g.name].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
          {m.via && (
            <span className="tape">
              <span><b>{m.via.name}</b>, {JOB[m.via.job]}</span>
              <span className="pips" role="img" aria-label={tr('Склеивает {0} раз из {1}', m.via.times, g.uses)}>{Array.from({ length: g.uses }, (_, i) => <i key={i} className={i < m.via!.times ? 'on' : ''} />)}</span>
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function Unseen({ items }: { items: SpliceMove[] }) {
  const { busy, act } = useAct();
  const [got, setGot] = useState<Record<number, string>>({});
  const put = (m: SpliceMove) => act(async () => {
    const was = got[m.tmdbId];
    const id = was ?? (await api.addTmdb(m.tmdbId)).id;
    await api.setWant(id, !was);
    setGot(({ [m.tmdbId]: _, ...rest }) => (was ? rest : { ...rest, [m.tmdbId]: id }));
  });
  return (
    <>
      <Sec title={tr('Ещё не в твоём дневнике')} />
      <div className="list">
        {items.map((m) => (
          <div key={m.tmdbId} className="wrap">
            <Poster title={m.title} path={m.poster} w={40} />
            <span className="grow"><b className="t16" lang={titleLang} style={{ display: 'block' }}>{m.title}</b><span className="note">{m.year}</span></span>
            <button className="btn small" aria-pressed={!!got[m.tmdbId]} aria-label={got[m.tmdbId] ? tr('Убрать из «Хочу»: {0}', m.title) : tr('Хочу посмотреть: {0}', m.title)} disabled={busy} onClick={() => void put(m)}>{got[m.tmdbId] ? tr('В «Хочу»') : tr('Хочу')}</button>
          </div>
        ))}
      </div>
    </>
  );
}
