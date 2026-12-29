import { useState } from 'react';
import { daysLeft } from '@domain/books.ts';
import { api, type BookNote, type HistoryItem, type Shelf } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel, isoDate, longDate, pages, span, WEEK, weekday } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Columns } from '../ui/Bars.tsx';
import { Chip, Out, Sec } from '../ui/Bits.tsx';
import { BookTile, PageLine, Progress } from '../ui/BookBits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { RatingCard } from '../ui/RatingCard.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { undoGone } from '../ui/undo.ts';
import { NoteRow, NoteSheet } from './NoteSheet.tsx';
import { BookSheet } from './BookSheet.tsx';
import { FilmSkeleton } from './Film.tsx';
import { FilmsOf } from './Adapted.tsx';
import { FeltSheet, feltText } from '../shelf/Felt.tsx';
import { ReadButtons } from '../shelf/ReadButtons.tsx';
import { say, toggleLike, useHistory, Visit } from './history.tsx';
import { ReviewSheet } from './ReviewSheet.tsx';
import { SHELVES } from './Library.tsx';
import { OpenBook } from '../reader/OpenBook.tsx';
import { useRating } from './useRating.ts';
import { WorkPeople } from '../people/WorkPeople.tsx';
import { titleLang, tr } from '../i18n.ts';

const day = (back: number) => isoDate(new Date(Date.now() - back * 86_400_000));

export function Book({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const d = useLoad(() => api.work(id), [id], `work.${id}`);
  const c = d.data;
  const [sheet, setSheet] = useState(false);
  const [feeling, setFeeling] = useState(false);
  const [whole, setWhole] = useState(false);
  const [review, setReview] = useState<HistoryItem | null>(null);
  const notes = useLoad(() => (api.demo ? Promise.resolve({ items: [] }) : api.notes.of(id)), [id]);
  const adapted = useLoad(() => api.adapted(id), [id]);
  const [note, setNote] = useState<BookNote | 'new' | null>(null);
  const { value, set } = useRating(id, c, toast);
  const peers = useLoad(() => api.peers(id), [id]);
  const { patch, remove, removing } = useHistory(toast, tr('Запись удалена'), c?.my.history);
  useChrome({ back: nav.pop });

  if (!c?.reading) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <FilmSkeleton />}</main>;

  const w = c.work;
  const r = c.reading;
  const author = w.directors?.join(', ') ?? '';
  const history = c.my.history.filter((h) => h.id !== removing);
  const reading = r.status === 'in_progress';
  const read = r.week.reduce((a, b) => a + b, 0);
  const left = r.pages ? daysLeft(r.page, r.pages, r.week) : null;

  const move = (status: Shelf, done: string) => run(() => api.setBook(id, { status }), done);
  async function run(fn: () => Promise<unknown>, done: string) {
    try {
      const r = await fn();
      haptic.select();
      toast({ text: done, action: undoGone(toast, r) });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: say(e, tr('Не получилось')) });
    }
    bump();
  }

  return (
    <>
      <main className="screen">
        <header className="top">
          <Poster title={c.title} path={w.posterPath} author={author} big w={112} />
          <div className="col grow" style={{ gap: 8 }}>
            <h1 className="t24" lang={titleLang}>{c.title}</h1>
            {author && (c.own ? <p className="note">{author}</p> : <p className="bys">{w.directors!.map((a) => <button key={a} onClick={() => nav.push({ name: 'author', who: a })}>{a}</button>)}</p>)}
            <p className="note">{[w.year, r.pages && pages(r.pages)].filter(Boolean).join(' · ')}</p>
            {(!r.status || r.status === 'want') && (
              <Chip on={r.status === 'want'} onClick={() => void run(() => (r.status ? api.removeBook(id) : api.setBook(id, { status: 'want' })), r.status ? tr('Убрали из «Хочу прочитать»') : tr('Добавили в «Хочу прочитать»'))}>
                <Icon name={r.status ? 'check' : 'plus'} size={16} />{tr('Хочу прочитать')}
              </Chip>
            )}
            {r.status && r.status !== 'want' && <p className="m">{SHELVES.find(([s]) => s === r.status)![1]}</p>}
          </div>
          <button className="ib edge" aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setSheet(true)}><Icon name="more" /></button>
        </header>

        <OpenBook id={id} />

        {(reading || r.status === 'paused' || r.status === 'dropped') && (
          <section className="card" aria-label={tr('Сколько прочитано')}>
            <Progress b={r} />
            <PageLine b={r} time speed={r.speed} />
            {reading
              ? <ReadButtons id={id} />
              : <button className="btn btn-main" onClick={() => void move('in_progress', tr('Теперь ты читаешь эту книгу'))}>{tr('Читать дальше')}</button>}
            {reading && <button className="link" onClick={() => nav.log(id)}>{tr('Дочитал')}</button>}
          </section>
        )}
        {reading && read > 0 && (
          <section className="card">
            <b>{tr('Страниц за неделю')}</b>
            <Columns values={r.week} labels={r.week.map((_, i) => WEEK[weekday(day(6 - i))]!)} say={(i) => longDate(day(6 - i))} height={72} />
            <span className="note">
              {tr('В среднем {0} в день', Math.max(1, Math.round(read / 7)))}{left != null && '. '}{left != null && tr('Дочитаешь к {0}', longDate(day(-left)))}
            </span>
          </section>
        )}
        {(!r.status || r.status === 'want') && (
          <div className="btns">
            <button className="btn btn-main" onClick={() => void move('in_progress', tr('Теперь ты читаешь эту книгу'))}>{tr('Начать читать')}</button>
            <button className="btn" onClick={() => nav.log(id)}>{tr('Уже прочитал')}</button>
          </div>
        )}
        {(r.status === 'done' || value != null) && (
          <RatingCard
            value={value}
            onChange={set}
            counts={c.my.scale}
            peers={peers.data}
            liked={c.my.liked}
            onLike={() => void toggleLike(c, history, patch, async () => nav.log(id))}
            empty={tr('Прочитал, без оценки')}
          />
        )}

        {(r.status === 'done' || r.status === 'dropped') && !api.demo && (
          <div className="list">
            <button aria-haspopup="dialog" onClick={() => setFeeling(true)}>
              <Icon name="pencil" />
              <span className="col grow" style={{ gap: 0 }}><span className="t16">{tr('Какой она была?')}</span><span className="note">{r.felt?.length ? feltText(r.felt) : tr('Настроение и темп, пара слов')}</span></span>
            </button>
          </div>
        )}
        {!!r.said?.length && <p className="note">{tr('Читатели чаще говорят: {0}', feltText(r.said).toLowerCase())}</p>}

        {c.overview && (
          <div>
            <p className={`text about${whole ? '' : ' cut'}`}>{c.overview}</p>
            {!whole && c.overview.length > 170 && <button className="link" onClick={() => setWhole(true)}>{tr('Полностью')}</button>}
          </div>
        )}

        {adapted.data && <FilmsOf films={adapted.data.films} book={value} />}

        {!!r.days?.length && <Journal days={r.days} />}

        {!api.demo && (!!r.status || !!notes.data?.items.length) && (
          <>
            <Sec title={tr('Цитаты и заметки')} />
            <div className="list">
              {notes.data?.items.map((n) => <NoteRow key={n.id} n={n} onClick={() => setNote(n)} />)}
              <button onClick={() => setNote('new')}><Icon name="plus" /><span className="grow t16">{tr('Сохранить цитату или мысль')}</span></button>
            </div>
          </>
        )}

        {history.length > 0 && (
          <>
            <Sec title={tr('Когда читал')} />
            <div className="list">
              {history.map((h, i) => (
                <Visit key={h.id} h={h} before={history[i + 1]?.watchedOn ?? null} rating={h.id === c.my.ratedEntry ? value : h.rating} onPatch={patch} onRemove={remove} onReview={setReview} what={tr('Удалить запись')} />
              ))}
            </div>
          </>
        )}

        {!api.demo && !c.own && <WorkPeople id={id} />}

        {c.more.length > 0 && (
          <>
            <Sec title={tr('Ещё: {0}', w.directors![0])} />
            <div className="rail">{c.more.map((m) => <BookTile key={m.id} b={{ ...m, directors: w.directors }}><Marks rating={m.rating} size={12} /></BookTile>)}</div>
          </>
        )}
        {c.own && <p className="note">{tr('Эту книгу добавил ты, другие её не видят')}</p>}
        {!!c.sources?.length && (
          <p className="note">{tr('Данные:')}{' '}{c.sources.map((s, i) => <span key={s.name}>{i > 0 && ', '}<Out href={s.url}>{s.name}</Out></span>)}</p>
        )}
      </main>
      {review && <ReviewSheet id={id} c={c} h={review} onClose={() => setReview(null)} />}
      {note && <NoteSheet book={{ id, title: c.title, page: reading ? r.page : 0 }} old={note === 'new' ? undefined : note} onClose={() => setNote(null)} />}
      {feeling && <FeltSheet id={id} title={c.title} now={r.felt ?? []} onClose={() => setFeeling(false)} />}
      {sheet && <BookSheet id={id} c={c} onClose={() => setSheet(false)} />}
    </>
  );
}

const FEW = 5;
// Журнал: сколько страниц и минут в какой день
function Journal({ days }: { days: { day: string; pages: number; minutes: number | null }[] }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <Sec title={tr('Журнал чтения')} />
      <ul className="log">
        {(all ? days : days.slice(0, FEW)).map((d) => <li key={d.day}><span>{dayLabel(d.day)}</span><span className="note">{[pages(d.pages), d.minutes && span(d.minutes)].filter(Boolean).join(' · ')}</span></li>)}
      </ul>
      {!all && days.length > FEW && <button className="link" onClick={() => setAll(true)}>{tr('Показать все дни')}</button>}
    </>
  );
}
