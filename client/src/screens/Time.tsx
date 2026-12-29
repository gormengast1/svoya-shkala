import { useState } from 'react';
import { api, type TimedFilm } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { endAt, films, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Chips, Sec } from '../ui/Bits.tsx';
import { Grid } from '../ui/Grid.tsx';
import { Poster } from '../ui/Poster.tsx';
import { freeTime, Ruler } from '../ui/Ruler.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { tr } from '../i18n.ts';
import { useParam } from '../place.ts';

const FROM = [['want', tr('Хочу посмотреть')], ['again', tr('Пересмотреть')]] as const;

// «Сколько у тебя времени»: что успеешь досмотреть, самое длинное первым
export function Time() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const [min, setMin] = useState(freeTime.get);
  const [from, setFrom] = useParam<'want' | 'again'>('from', 'want', ['want', 'again']);
  const d = useLoad<TimedFilm[]>(async () => {
    if (from === 'want') return (await api.want()).items;
    // пересмотреть предлагаем только то, что понравилось
    const { items } = await api.films({ sort: 'runtime', min: 4, maxMin: 180, limit: 3000 }, 0);
    return items.map((f) => ({ ...f, runtime: f.runtime ?? null, directors: f.directors ?? null }));
  }, [from], `time.${from}`);
  const fit = (d.data ?? []).filter((w) => w.runtime && w.runtime <= min).sort((a, b) => b.runtime! - a.runtime!);
  const [first, ...rest] = fit;

  function change(v: number) {
    if (v !== min) haptic.select();
    setMin(v);
    freeTime.set(v);
  }

  return (
    <main className="screen">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="grow">
          <h1 className="t16" style={{ fontFamily: 'inherit', fontWeight: 400, letterSpacing: 0 }}>{tr('Сколько у тебя времени?')}</h1>
          <div className="t56">{span(min)}</div>
        </div>
        <span className="m" aria-live="polite">{d.data && (fit.length ? films(fit.length) : tr('Ничего'))}</span>
      </div>
      <Ruler value={min} onChange={change} />
      <Chips label={tr('Откуда выбирать')} value={from} options={FROM} onChange={setFrom} />
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={3} />)}
      {d.data && !first && (
        <div className="card">
          <h2>{d.data.length ? tr('Фильм не успеть') : tr('Список пока пуст')}</h2>
          <p className="note">
            {d.data.length
              ? tr('За {0} из этого списка ничего не досмотреть. Прибавь времени на линейке.', span(min))
              : from === 'want'
                ? tr('Добавь фильмы в «Хочу посмотреть», и здесь будет из чего выбрать')
                : tr('Здесь будут фильмы, которым ты поставил 4 и выше')}
          </p>
          {!d.data.length && <div className="btns"><button className="btn" onClick={() => nav.push({ name: 'search', kind: 'film' })}>{tr('Найти фильм')}</button></div>}
        </div>
      )}
      {first && (
        <div className="card">
          <button className="top" onClick={() => nav.push({ name: 'film', id: first.id })}>
            <Poster title={first.title} path={first.poster} big w={96} />
            <span className="col grow" style={{ gap: 8 }}>
              <span className="m">{tr('Закончится в {0}', endAt(first.runtime!))}</span>
              <span className="serif t20">{first.title}</span>
              {first.directors && <span className="note">{first.directors.join(', ')}</span>}
              <span className="note">{[first.year, span(first.runtime!)].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
          <div className="btns">
            <button className="btn btn-main" onClick={() => nav.log(first.id)}>{tr('Посмотрел')}</button>
            <button className="btn" onClick={() => nav.push({ name: 'film', id: first.id })}>{tr('Подробнее')}</button>
          </div>
        </div>
      )}
      {rest.length > 0 && (
        <>
          <Sec title={tr('Ещё успеешь')} />
          <Grid items={rest} step={24} note={(w) => <span className="note">{tr('до {0}', endAt(w.runtime!))}</span>} />
        </>
      )}
    </main>
  );
}
