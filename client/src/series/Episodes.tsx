import { useState } from 'react';
import { api, type EpisodeRow, type Episodes as Eps, type Season } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel, eps, num, rating as fmt, runtime, today } from '../format.ts';
import { tr } from '../i18n.ts';
import { bump } from '../store.ts';
import { haptic } from '../tg.ts';
import { Sec } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks, RateInput } from '../ui/Marks.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { epCode, epTitle, leftText, soonText, STATUS, useMark } from './bits.tsx';

const find = (s: Eps, id: string | null) => {
  for (const x of s.seasons) for (const e of x.episodes) if (e.id === id) return { ...e, season: x.number };
  return null;
};

// Главное на карточке сериала: какая серия следующая и кнопка, которая её отмечает
export function NextUp({ id, title, s }: { id: string; title: string; s: Eps }) {
  const { busy, mark } = useMark();
  const next = find(s, s.next);
  const soon = find(s, s.soon);
  const all = s.seasons.flatMap((x) => x.episodes);
  const seen = all.filter((e) => e.seen).length;
  const aired = all.filter((e) => e.aired).length;
  if (!next && !soon && !seen) return <p className="note">{tr('Даты серий ещё не объявили')}</p>;
  return (
    <section className="card">
      {next ? (
        <div>
          <p className="note">{seen ? tr('Дальше смотреть') : tr('Начать с начала')}</p>
          <h2>{epTitle(next)}</h2>
          <p className="note">{[epCode(next), next.runtime && runtime(next.runtime)].filter(Boolean).join(' · ')}</p>
        </div>
      ) : (
        <div>
          <h2>{soon ? tr('Всё вышедшее посмотрел') : s.ended ? tr('Сериал досмотрел') : tr('Всё вышедшее посмотрел')}</h2>
          {!soon && !s.ended && <p className="note">{tr('Дату новых серий пока не объявили')}</p>}
        </div>
      )}
      {aired > 0 && <span className="pb" aria-hidden="true"><i style={{ width: `${(seen / aired) * 100}%` }} /></span>}
      {seen > 0 && <p className="note">{[tr('{0} из {1}', num(seen), eps(aired)), leftText(s.left)].filter(Boolean).join(' · ')}</p>}
      {soon && <p className="note">{tr('Выйдет: {0}, {1}', epCode(soon), soonText(soon.airDate!))}</p>}
      {next && <div className="btns"><button className="btn btn-main" disabled={busy} onClick={() => void mark(id, title, next)}>{tr('Отметить серию')}</button></div>}
    </section>
  );
}

// Полка сериала. «Смотрю», «Жду» и «Досмотрел» ставятся сами от отметок, здесь их можно поправить
export function StatusPick({ id, s }: { id: string; s: Eps }) {
  const toast = useToast();
  async function put(v: string) {
    try {
      await api.series.status(id, (v || null) as Eps['status']);
      toast({ text: v ? tr('Полка: {0}', STATUS.find(([x]) => x === v)![1]) : tr('Убрали с полок') });
    } catch (e) {
      haptic.fail();
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не получилось') });
    }
    bump();
  }
  const options = STATUS.filter(([v]) => v !== 'waiting' || s.status === 'waiting');
  return <Pick label={tr('Полка')} value={s.status ?? ''} on={!!s.status} options={[...(s.status ? [] : [['', tr('Выбрать полку')] as [string, string]]), ...options, ...(s.status ? [['', tr('Убрать с полок')] as [string, string]] : [])]} onChange={(v) => v !== (s.status ?? '') && void put(v)} />;
}

export function Seasons({ id, title, s }: { id: string; title: string; s: Eps }) {
  const m = useMark();
  const now = find(s, s.next ?? s.soon)?.season ?? s.seasons[0]?.number;
  const [open, setOpen] = useState<number | null>(now ?? null);
  const [picked, setPicked] = useState<{ season: Season; e: EpisodeRow } | null>(null);
  if (!s.seasons.length) return null;
  return (
    <>
      <Sec title={tr('Сезоны')} />
      <div className="list seasons">
        {s.seasons.map((x) => {
          const aired = x.episodes.filter((e) => e.aired);
          const seen = x.episodes.filter((e) => e.seen).length;
          const on = open === x.number;
          return (
            <div key={x.number} className="season">
              <button className="row" aria-expanded={on} onClick={() => (haptic.select(), setOpen(on ? null : x.number))}>
                <span className="grow">
                  <b className="t16" style={{ display: 'block' }}>{tr('{0} сезон', x.number)}</b>
                  <span className="note">{!aired.length ? tr('ещё не вышел') : seen ? tr('{0} из {1}', num(seen), eps(aired.length)) : eps(aired.length)}</span>
                </span>
                {seen > 0 && seen === aired.length && <Icon name="check" size={20} />}
                <span className={`turn${on ? ' on' : ''}`}><Icon name="chevron" size={16} /></span>
              </button>
              {on && <Open id={id} title={title} x={x} m={m} aired={aired} seen={seen} onPick={(e) => setPicked({ season: x, e })} />}
            </div>
          );
        })}
      </div>
      {picked && <EpisodeSheet id={id} title={title} s={s} season={picked.season} e={find(s, picked.e.id) ?? picked.e} m={m} onClose={() => setPicked(null)} />}
    </>
  );
}

function Open({ id, title, x, m, aired, seen, onPick }: { id: string; title: string; x: Season; m: ReturnType<typeof useMark>; aired: EpisodeRow[]; seen: number; onPick: (e: EpisodeRow) => void }) {
  const rest = aired.filter((e) => !e.seen);
  const rated = x.episodes.filter((e) => e.rating != null);
  return (
    <div className="eps">
      {rated.length >= 3 && <EpGraph rated={rated} />}
      {seen > 0 && <SeasonRate id={id} x={x} />}
      <ul aria-busy={m.busy}>
        {x.episodes.map((e) => (
          <li key={e.id} className="row">
            <button className="row grow" aria-haspopup="dialog" disabled={!e.aired && !e.airDate} onClick={() => onPick(e)}>
              <span className="n">{e.number}</span>
              <span className="grow">
                <span className="t16" style={{ display: 'block' }}>{epTitle(e)}</span>
                <span className="note">{[e.airDate ? (e.aired ? dayLabel(e.airDate) : soonText(e.airDate)) : tr('дата неизвестна'), e.runtime && runtime(e.runtime)].filter(Boolean).join(' · ')}</span>
                {e.rating != null && <Marks rating={e.rating} size={12} />}
              </span>
            </button>
            {e.aired && (
              <button
                className="ib check" aria-pressed={e.seen} disabled={m.busy} aria-label={tr('Серия {0}: просмотрена', e.number)}
                onClick={() => void (e.seen
                  ? m.put(id, { clear: [e.id] }, tr('Отметка снята: {0}', epCode({ season: x.number, number: e.number })))
                  : m.mark(id, title, { ...e, season: x.number }))}
              ><Icon name="check" /></button>
            )}
          </li>
        ))}
      </ul>
      {rest.length > 0 && (
        <button className="btn" disabled={m.busy} onClick={() => void m.put(id, { mark: rest.map((e) => ({ id: e.id, on: null })) }, tr('Отмечен {0} сезон', x.number))}>
          {seen ? tr('Отметить остальные') : tr('Отметить весь сезон')}
        </button>
      )}
    </div>
  );
}

function SeasonRate({ id, x }: { id: string; x: Season }) {
  const [v, put] = useRate(x.rating, (r) => api.series.rateSeason(id, x.number, r));
  return (
    <div className="srate">
      <span className="note">{v == null ? tr('Твоя оценка сезона') : tr('Твоя оценка сезона: {0}', fmt(v))}</span>
      <RateInput value={v} onChange={put} />
    </div>
  );
}

// Ведём пальцем: на сервер уходит только последнее значение
function useRate(first: number | null, save: (r: number | null) => Promise<unknown>) {
  const toast = useToast();
  const [v, setV] = useState(first);
  const [wait] = useState<{ t: number }>({ t: 0 });
  const put = (r: number | null) => {
    setV(r);
    window.clearTimeout(wait.t);
    wait.t = window.setTimeout(() => void save(r).then(bump, (e) => {
      haptic.fail();
      setV(first);
      toast({ bad: true, text: e instanceof Error ? e.message : tr('Не сохранилось') });
    }), 500);
  };
  return [v, put] as const;
}

// Оценки серий: видно, где сезон просел. Есть и словами для диктора
function EpGraph({ rated }: { rated: EpisodeRow[] }) {
  const best = rated.reduce((a, b) => (b.rating! > a.rating! ? b : a));
  return (
    <figure className="epg">
      <div role="img" aria-label={rated.map((e) => tr('серия {0}: {1}', e.number, fmt(e.rating!))).join(', ')}>
        {rated.map((e) => <span key={e.id}><i style={{ height: `${e.rating! * 20}%` }} /><b>{e.number}</b></span>)}
      </div>
      <figcaption className="note">{tr('Твои оценки серий. Выше всех: {0}', epTitle(best))}</figcaption>
    </figure>
  );
}

function EpisodeSheet({ id, title, s, season, e, m, onClose }: { id: string; title: string; s: Eps; season: Season; e: EpisodeRow; m: ReturnType<typeof useMark>; onClose: () => void }) {
  useChrome({ back: onClose });
  const [v, put] = useRate(e.rating, (r) => api.series.rate(id, e.id, r));
  const code = { season: season.number, number: e.number };
  const before = s.seasons.flatMap((x) => x.episodes.filter((y) => y.aired && !y.seen && (x.number < season.number || (x.number === season.number && y.number < e.number))));
  const finish = (ok: Promise<boolean>) => void ok.then((yes) => yes && onClose());
  return (
    <Sheet label={epTitle(e)} onClose={onClose}>
      <SheetHead title={epTitle(e)} onClose={onClose} />
      <p className="note">{[epCode(code), e.airDate && dayLabel(e.airDate), e.runtime && runtime(e.runtime)].filter(Boolean).join(' · ')}</p>
      {!e.aired && <p>{tr('Ещё не вышла: {0}', soonText(e.airDate!))}</p>}
      {e.seen && <p className="note">{e.on ? tr('Смотрел: {0}', dayLabel(e.on)) : tr('Смотрел, день не указан')}</p>}
      {e.aired && (
        <>
          {e.seen && <div className="col" style={{ alignItems: 'center' }}><span className="note">{v == null ? tr('Оценка серии') : tr('Оценка серии: {0}', fmt(v))}</span><RateInput value={v} onChange={put} /></div>}
          <div className="col" style={{ gap: 8 }}>
            {!e.seen && <button className="btn btn-main" disabled={m.busy} onClick={() => finish(m.mark(id, title, { id: e.id, ...code }))}>{tr('Отметить серию')}</button>}
            {before.length > 0 && (
              <button className="btn" disabled={m.busy} onClick={() => finish(m.put(id, { mark: [...before.map((y) => ({ id: y.id, on: null })), ...(e.seen ? [] : [{ id: e.id, on: today() }])] }, tr('Отмечено: {0}', eps(before.length + (e.seen ? 0 : 1)))))}>
                {tr('Отметить всё до этой серии')}
              </button>
            )}
            {e.seen && !e.on && <button className="btn" disabled={m.busy} onClick={() => finish(m.put(id, { mark: [{ id: e.id, on: today() }] }, tr('Записано в дневник')))}>{tr('Смотрел сегодня')}</button>}
            {e.seen && <button className="btn" disabled={m.busy} onClick={() => finish(m.put(id, { clear: [e.id] }, tr('Отметка снята: {0}', epCode(code))))}>{tr('Снять отметку')}</button>}
          </div>
        </>
      )}
    </Sheet>
  );
}
