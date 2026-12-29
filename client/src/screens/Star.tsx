import { useState } from 'react';
import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { fullDate } from '../format.ts';
import { tr } from '../i18n.ts';
import { useParam, useShown } from '../place.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Chips } from '../ui/Bits.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { TmdbFilms } from '../ui/TmdbRail.tsx';
import { JOB } from './FilmFacts.tsx';

// Актёр, режиссёр, оператор: все фильмы и сколько из них ты видел
export function Star({ id }: { id: number }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.person(id), [id]);
  const [picked, setJob] = useParam<string>('job', '');
  const [whole, setWhole] = useState(false);
  const [n, setN] = useShown(60);
  const p = d.data;
  if (!p) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />}</main>;
  const group = p.jobs.find((j) => j.job === picked) ?? p.jobs[0];
  const seen = group?.films.filter((f) => f.seen).length ?? 0;
  return (
    <main className="screen">
      <header className="top">
        <Poster title={p.name} path={p.photo} w={112} big />
        <div className="col grow" style={{ gap: 8 }}>
          <h1 className="t24">{p.name}</h1>
          {p.born && <p className="note">{p.died ? `${fullDate(p.born)} – ${fullDate(p.died)}` : fullDate(p.born)}</p>}
          {p.place && <p className="note">{p.place}</p>}
        </div>
      </header>
      {p.bio && (
        <div>
          <p className={`text about${whole ? '' : ' cut'}`}>{p.bio}</p>
          {!whole && p.bio.length > 170 && <button className="link" onClick={() => setWhole(true)}>{tr('Полностью')}</button>}
        </div>
      )}
      {p.jobs.length > 1 && <Chips label={tr('Кем работал')} value={group!.job} options={p.jobs.map((j) => [j.job, `${JOB[j.job]}, ${j.films.length}`] as const)} onChange={(j) => (setJob(j), setN(60))} />}
      {group && (
        <>
          <div className="col" style={{ gap: 8 }}>
            <p className="m">{tr('Смотрел {0} из {1}', seen, group.films.length)}</p>
            <span className="progress"><i style={{ width: `${(seen / group.films.length) * 100}%` }} /></span>
          </div>
          <TmdbFilms items={group.films.slice(0, n)} grid />
          {n < group.films.length && <button className="btn" onClick={() => setN(n + 60)}>{tr('Показать ещё')}</button>}
        </>
      )}
      <p className="note">{tr('Данные TMDB')}</p>
    </main>
  );
}
