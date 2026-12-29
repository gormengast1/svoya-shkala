import { useEffect, useRef, useState } from 'react';
import { api, type QuizDay, type QuizQuestion, type TmdbLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { fullDate, longDate, plural, rating as fmt } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useAct } from '../people/bits.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic, shareLink } from '../tg.ts';
import { Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster, posterUrl } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { TmdbFilms } from '../ui/TmdbRail.tsx';
import { useToast } from '../ui/Toast.tsx';

const hit = (q: QuizQuestion) => q.pick !== undefined && q.pick === q.right;
const next = (d: QuizDay) => d.questions.findIndex((q) => q.pick === undefined);
const outOf = (d: QuizDay) => tr('{0} из {1}', d.score, d.total);

// Полоски вопросов: закрашена — угадал, контур — нет
function Dots({ d, at }: { d: QuizDay; at?: number }) {
  return (
    <span className="dots" aria-hidden="true">
      {d.questions.map((q, i) => <i key={i} className={q.pick === undefined ? (i === at ? 'now' : undefined) : hit(q) ? 'hit' : 'miss'} />)}
    </span>
  );
}

// Карточка на главной. Квиз не собрался — карточки нет, остальное важнее
export function QuizCard() {
  const nav = useNav();
  const d = useLoad(() => api.quiz.get(), [], 'quiz').data;
  if (!d) return null;
  const left = d.questions.filter((q) => q.pick === undefined).length;
  return (
    <button className="card" onClick={() => nav.push({ name: 'quiz' })}>
      <span className="row" style={{ alignItems: 'baseline' }}>
        <span className="serif t20 grow">{tr('Киноквиз дня')}</span>
        <span className="m">{d.done ? outOf(d) : left < d.total ? tr('Доиграть') : tr('Играть')}</span>
      </span>
      <Dots d={d} />
      <span className="note">{d.done ? tr('Новый будет завтра') : tr('Пять вопросов, у всех сегодня одинаковые')}</span>
    </button>
  );
}

// Без ключа: сохранённый ответ главной не знает, на каком вопросе остановились
export function Quiz() {
  const nav = useNav();
  const d = useLoad(() => api.quiz.get(), []);
  const [live, setLive] = useState<QuizDay | null>(null);
  const day = live ?? d.data;
  if (!day) return <Wait error={d.error} retry={d.reload} back={nav.pop} />;
  return <Play key={day.day} first={day} onAnswer={setLive} />;
}

function Wait({ error, retry, back }: { error: unknown; retry: () => void; back: () => void }) {
  useChrome({ back });
  return (
    <main className="screen">
      <h1>{tr('Киноквиз дня')}</h1>
      {error ? <ErrorBox error={error} retry={retry} /> : <Skeleton rows={5} />}
    </main>
  );
}

function Play({ first, onAnswer }: { first: QuizDay; onAnswer: (d: QuizDay) => void }) {
  const nav = useNav();
  const toast = useToast();
  const [d, setD] = useState(first);
  const [at, setAt] = useState(() => (first.done ? -1 : next(first))); // -1 — итог
  const [busy, setBusy] = useState<number | null>(null);
  const top = useRef<HTMLElement>(null);
  const q = at < 0 ? null : d.questions[at]!;
  const answered = q?.pick !== undefined;
  useEffect(() => {
    top.current?.scrollTo(0, 0); // в скобках: в новых браузерах scrollTo отдаёт обещание, и React ронял экран
  }, [at]);
  const played = useRef(false);
  useEffect(() => () => {
    if (played.current) bump(); // карточка на главной покажет, где остановились
  }, []);
  // следующий кадр грузим заранее
  useEffect(() => {
    const src = d.questions[at + 1]?.image;
    if (at >= 0 && src) new Image().src = posterUrl(src, 'w780')!;
  }, [at, d]);

  async function pick(n: number) {
    if (busy != null || answered) return;
    setBusy(n);
    try {
      const r = await api.quiz.answer(d.day, at, n);
      (hit(r.questions[at]!) ? haptic.ok : haptic.fail)();
      played.current = true;
      setD(r);
      onAnswer(r);
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
    } finally {
      setBusy(null);
    }
  }
  const { act } = useAct();
  const share = () => void act(async () => {
    const marks = d.questions.map((x) => (hit(x) ? '●' : '○')).join('');
    shareLink((await api.quiz.link()).link, `${tr('Киноквиз дня, {0}: {1}', longDate(d.day), outOf(d))}\n${marks}`);
  });
  useChrome({
    back: nav.pop,
    main: !q ? { text: tr('Поделиться'), onClick: share } : answered ? { text: d.done ? tr('Итог') : tr('Следующий вопрос'), onClick: () => setAt(d.done ? -1 : next(d)) } : null,
  });

  if (!q) return <Result d={d} />;
  return (
    <main className="screen" ref={top}>
      <Dots d={d} at={at} />
      <div className="col">
        <span className="note">{tr('Вопрос {0} из {1}', at + 1, d.total)}</span>
        <h1>{q.kind === 'still' ? tr('Из какого фильма кадр?') : q.kind === 'director' ? tr('Кто режиссёр?') : tr('Что оценили выше?')}</h1>
        {q.kind === 'higher' && <span className="note">{tr('По средней оценке зрителей TMDB')}</span>}
      </div>
      {q.kind === 'still' && <img key={q.image} className="still" src={posterUrl(q.image, 'w780')!} alt={tr('Кадр из фильма')} />}
      {q.kind === 'director' && (
        <div className="top">
          <Poster title={q.film!.title} path={q.film!.poster} big w={96} />
          <span className="col grow"><span className="serif t20" lang={titleLang}>{q.film!.title}</span><span className="note">{q.film!.year}</span></span>
        </div>
      )}
      <div className={`opts${q.kind === 'higher' ? ' duo' : ''}`} role="group" aria-label={tr('Варианты')} aria-busy={busy != null}>
        {q.options.map((o, i) => {
          const state = !answered ? undefined : i === q.right ? 'hit' : i === q.pick ? 'miss' : 'rest';
          return (
            <button key={i} className={state} disabled={answered || busy != null} onClick={() => void pick(i)}>
              {q.kind === 'higher' && <Poster title={o.text} path={o.poster ?? null} big />}
              <span className="grow" lang={titleLang}>{o.text}{o.year != null && <span className="note"> {o.year}</span>}</span>
              {o.rating != null && <b className="t20">{fmt(o.rating)}</b>}
              {state === 'hit' && <Icon name="check" size={20} />}
              {state === 'miss' && <Icon name="close" size={20} />}
            </button>
          );
        })}
      </div>
      <p className="m" role="status">{answered && (hit(q) ? tr('Верно') : tr('Мимо. Правильно: {0}', q.options[q.right!]!.text))}</p>
    </main>
  );
}

function Result({ d }: { d: QuizDay }) {
  const nav = useNav();
  // фильмы, про которые спрашивали: любой можно открыть и отложить на вечер
  const films = d.questions.flatMap((q): TmdbLite[] => (q.film ? [q.film] : q.options.map((o) => ({ tmdbId: o.tmdbId!, title: o.text, year: o.year ?? null, poster: o.poster ?? null }))));
  return (
    <main className="screen">
      <div className="col">
        <h1>{tr('Киноквиз дня')}</h1>
        <span className="note">{fullDate(d.day)}</span>
      </div>
      <div className="card">
        <span className="t56">{outOf(d)}</span>
        <Dots d={d} />
        <span className="note">{d.mean != null ? tr('Сегодня в среднем угадывают {0} {1}', fmt(d.mean), plural(Math.floor(d.mean), 'ответ', 'ответа', 'ответов')) : tr('Новый будет завтра')}</span>
      </div>
      <button className="btn" onClick={() => nav.push({ name: 'picture', of: { kind: 'quiz', date: fullDate(d.day), score: outOf(d), hits: d.questions.map(hit) } })}>{tr('Картинка для истории')}</button>
      <Sec title={tr('Фильмы из квиза')} />
      <TmdbFilms items={films} />
    </main>
  );
}
