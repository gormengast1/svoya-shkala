import { useEffect, useState } from 'react';
import { api, type TimedFilm } from '../api/index.ts';
import { blindLine } from '../blind.ts';
import { useChrome } from '../chrome.tsx';
import { endAt, films as count, genre, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Poster } from '../ui/Poster.tsx';
import { Skeleton } from '../ui/States.tsx';
import { titleLang, tr } from '../i18n.ts';

function shuffle<T>(xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// Один фильм из отобранных. Вслепую: без названия и постера, пока не откроешь.
// Идём по перемешанному списку: пока не показали все, никто не повторится.
export function Chance({ films, blind }: { films: TimedFilm[]; blind: boolean }) {
  const nav = useNav();
  const [order, setOrder] = useState(() => shuffle(films));
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(!blind);
  const w = order[i]!;
  useEffect(() => void api.used(blind ? 'blind' : 'random').catch(() => {}), [blind]); // счёт не важнее выбора

  function next() {
    haptic.select();
    setOpen(!blind);
    if (i + 1 < order.length) return setI(i + 1);
    setOrder(shuffle(films));
    setI(0);
  }
  useChrome({ back: nav.pop });

  return (
    <main className="screen">
      <h1>{blind ? tr('Вслепую') : tr('Случайный фильм')}</h1>
      <p className="note">{tr('Из отобранного: {0}', count(films.length))}</p>
      {open ? (
        <div className="card">
          <button className="top" onClick={() => nav.push({ name: 'film', id: w.id })}>
            <Poster title={w.title} path={w.poster} big w={112} />
            <span className="col grow" style={{ gap: 8 }}>
              <span className="serif t20" lang={titleLang}>{w.title}</span>
              {w.directors && <span className="note">{w.directors.join(', ')}</span>}
              <span className="note">{[w.year, w.runtime && span(w.runtime)].filter(Boolean).join(' · ')}</span>
              {w.runtime && <span className="note">{tr('Если начать сейчас, до {0}', endAt(w.runtime))}</span>}
            </span>
          </button>
        </div>
      ) : <Blind key={w.id} w={w} />}
      <div className="btns">
        {open
          ? <button className="btn btn-main" onClick={() => nav.push({ name: 'film', id: w.id })}>{tr('Подробнее')}</button>
          : <button className="btn btn-main" onClick={() => (haptic.ok(), setOpen(true))}>{tr('Открыть')}</button>}
        <button className="btn" disabled={films.length < 2} onClick={next}>{tr('Другой')}</button>
      </div>
    </main>
  );
}

function Blind({ w }: { w: TimedFilm }) {
  const d = useLoad(() => api.work(w.id), [w.id]);
  const line = d.data && blindLine(d.data.overview, [d.data.title, d.data.work.originalTitle, w.title]);
  return (
    <div className="card" aria-live="polite">
      <span className="serif t24">{[w.year, w.runtime && span(w.runtime)].filter(Boolean).join(' · ') || tr('Без подсказок')}</span>
      {!!w.genres?.length && <span className="note">{w.genres.map(genre).join(', ')}</span>}
      {!d.data && !d.error && <Skeleton rows={1} />}
      {(!!d.data || !!d.error) && <p className="t16">{line ?? tr('Описания нет. Тем интереснее')}</p>}
    </div>
  );
}
