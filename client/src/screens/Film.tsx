import { useEffect, useRef, useState } from 'react';
import { api, type EntryPatch, type HistoryItem, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { stepIndex, total } from '@domain/scale.ts';
import { between, country, endAt, fullDate, num, plural, rating as fmt, runtime, today, WEEK_FULL, weekday } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Chip, Sec } from '../ui/Bits.tsx';
import { Rail } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks, RateInput } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { RateNote } from '../ui/RateNote.tsx';
import { ReviewText } from '../ui/ReviewText.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useRating } from './useRating.ts';
import { FilmSheet } from './FilmSheet.tsx';

const UNDO_FOR = 5000; // столько же висит тост с «Отменить»
export const say = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function Film({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const d = useLoad(() => api.work(id), [id]);
  const c = d.data;
  const [sheet, setSheet] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const { value, set } = useRating(id, c, toast);
  const peers = useLoad(() => api.peers(id), [id]);
  useChrome({ back: nav.pop });

  async function patch(h: HistoryItem, p: EntryPatch, done: string) {
    try {
      await api.patchEntry(h.id, p);
      haptic.select();
      toast({ text: done });
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, 'Не сохранилось') });
    }
    bump();
  }

  // Удаляем не сразу: пока висит «Отменить», запись цела на сервере.
  const removal = useRef<{ timer: number; run: () => void } | null>(null);
  function remove(h: HistoryItem) {
    removal.current?.run();
    setRemoving(h.id);
    const run = () => {
      window.clearTimeout(timer);
      removal.current = null;
      api
        .deleteEntry(h.id)
        .catch((e) => toast({ text: say(e, 'Не получилось удалить') }))
        .finally(() => {
          setRemoving((x) => (x === h.id ? null : x));
          bump();
        });
    };
    const timer = window.setTimeout(run, UNDO_FOR);
    removal.current = { timer, run };
    toast({
      text: 'Просмотр удалён',
      action: {
        text: 'Отменить',
        onClick: () => {
          window.clearTimeout(timer);
          removal.current = null;
          setRemoving(null);
        },
      },
    });
  }
  useEffect(() => () => removal.current?.run(), []);

  if (!c) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <FilmSkeleton />}</main>;

  const w = c.work;
  const history = c.my.history.filter((h) => h.id !== removing);
  const seen = history.length > 0 || value != null;
  const n = c.my.scale[value == null ? -1 : stepIndex(value)] ?? 0;
  const max = Math.max(1, ...c.my.scale);
  const facts = [w.year, runtime(w.runtimeMin), w.countries?.slice(0, 2).map(country).join(', ')].filter(Boolean).join(' · ');

  // «Нравится» показываем на фильме, хранится оно на просмотрах: снимаем со всех, ставим на последний
  async function like() {
    if (history.length) {
      if (c!.my.liked) await Promise.all(history.filter((h) => h.liked).map((h) => patch(h, { liked: false }, 'Больше не «Нравится»')));
      else await patch(history[0]!, { liked: true }, 'Нравится');
      return;
    }
    await quiet(() => mark(id, c!, value, true), 'Нравится');
  }

  async function quiet(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      haptic.select();
      toast({ text: done });
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, 'Не получилось') });
    }
    bump();
  }

  return (
    <>
      <main className="screen">
        <header className="top">
          <Poster title={c.title} path={w.posterPath} big w={112} />
          <div className="col grow" style={{ gap: 8 }}>
            <h1 className="t24" lang="ru">{c.title}</h1>
            {c.title !== w.originalTitle && <p className="note">{w.originalTitle}</p>}
            {!!w.directors?.length && <p className="note">{w.directors.join(', ')}</p>}
            <p className="note">{facts}</p>
            {!seen && w.runtimeMin != null && <p className="note">Если начать сейчас, до {endAt(w.runtimeMin)}</p>}
            {!seen && (
              <Chip on={c.want} onClick={() => void quiet(() => api.setWant(id, !c.want), c.want ? 'Убрали из «Хочу посмотреть»' : 'Добавили в «Хочу посмотреть»')}>
                <Icon name={c.want ? 'check' : 'plus'} size={16} />Хочу посмотреть
              </Chip>
            )}
          </div>
          <button className="ib edge" aria-label="Ещё" aria-haspopup="dialog" onClick={() => setSheet(true)}><Icon name="more" /></button>
        </header>

        <section className="card" aria-label="Твоя оценка">
          <div className="row" style={{ margin: '-12px 0' }}>
            <span className="note grow">{value == null && seen ? 'Смотрел, без оценки' : 'Твоя оценка'}</span>
            <button className="ib edge" style={{ margin: '0 -12px 0 0' }} aria-label="Нравится" aria-pressed={c.my.liked} onClick={() => void like()}><Icon name="like" fill={c.my.liked} /></button>
          </div>
          <div className="rate">
            <RateInput value={value} onChange={set} />
            <b>{value == null ? '' : fmt(value)}</b>
          </div>
          <RateNote value={value} counts={c.my.scale} peers={peers.data} />
          {c.my.scale.some(Boolean) && (
            <>
              <div className="mini" aria-hidden="true">
                {c.my.scale.map((x, i) => <i key={i} data-on={value != null && i === stepIndex(value) ? '' : undefined} style={{ height: Math.round((x / max) * 40) }} />)}
              </div>
              <span className="note">
                {value == null
                  ? `Всего твоих оценок: ${num(total(c.my.scale))}`
                  : `Такую оценку ты ставил ${num(n)} ${plural(n, 'раз', 'раза', 'раз')} из ${num(total(c.my.scale))}`}
              </span>
            </>
          )}
        </section>

        <div className="btns">
          <button className="btn btn-main" onClick={() => nav.log(id)}>{seen ? 'Записать ещё раз' : 'Записать просмотр'}</button>
        </div>

        {c.overview && (
          <div>
            <p className={`text about${whole ? '' : ' cut'}`}>{c.overview}</p>
            {!whole && c.overview.length > 170 && <button className="link" onClick={() => setWhole(true)}>Полностью</button>}
            {c.overviewByAi && <p className="note">Пересказ ИИ</p>}
          </div>
        )}

        {history.length > 0 && (
          <>
            <Sec title="Когда смотрел" />
            <div className="list">
              {history.map((h, i) => (
                <Visit key={h.id} h={h} before={history[i + 1]?.watchedOn ?? null} rating={h.id === c.my.ratedEntry ? value : h.rating} onPatch={patch} onRemove={remove} />
              ))}
            </div>
          </>
        )}

        {c.more.length > 0 && (
          <>
            <Sec title={w.directors!.length > 1 ? 'Ещё у этих режиссёров' : `Ещё: ${w.directors![0]}`} />
            <Rail items={c.more} note={(m) => (m.rating == null ? <span className="note">{m.year}</span> : <Marks rating={m.rating} size={12} />)} />
          </>
        )}

        {c.community.watchers > 1 && c.community.average != null && (
          <p className="note">
            Средняя в Кинокубрике {fmt(Math.round(c.community.average * 10) / 10)}, {c.community.watchers}{' '}
            {plural(c.community.watchers, 'человек', 'человека', 'человек')}
          </p>
        )}
        {c.attribution && <p className="note">{c.attribution}</p>}
      </main>
      {sheet && <FilmSheet id={id} c={c} value={value} onRate={set} onClose={() => setSheet(false)} />}
    </>
  );
}

// «Нравится» и «смотрел» без просмотра заводят запись без даты: в дневник она не попадает
export async function mark(id: string, c: WorkCard, rating: number | null, liked: boolean) {
  await api.createEntry(
    { workId: id, watchedOn: null, rating, rewatch: false, liked, inCinema: false, clientId: crypto.randomUUID() },
    { title: c.title, poster: c.work.posterPath },
  );
  if (c.want) await api.setWant(id, false);
}

function Visit({ h, before, rating, onPatch, onRemove }: {
  h: WorkCard['my']['history'][number];
  before: string | null; // предыдущий просмотр
  rating: number | null;
  onPatch: (h: HistoryItem, p: EntryPatch, done: string) => Promise<void>;
  onRemove: (h: HistoryItem) => void;
}) {
  const day = h.watchedOn ? fullDate(h.watchedOn) : 'День не указан';
  return (
    <div style={{ flexWrap: 'wrap', paddingRight: 4 }}>
      <span className="col grow">
        <span className="t16">{day}</span>
        {h.watchedOn && <span className="note">{WEEK_FULL[weekday(h.watchedOn)]}{before && `, через ${between(before, h.watchedOn)}`}</span>}
        <Marks rating={rating} liked={h.liked} rewatch={h.rewatch} inCinema={h.inCinema} />
      </span>
      <span className="row" style={{ gap: 0 }}>
        <label className="ib">
          <Icon name="calendar" />
          <input
            type="date"
            max={today()}
            defaultValue={h.watchedOn ?? ''}
            key={h.watchedOn}
            aria-label={`Сменить день: ${day}`}
            onClick={(e) => e.currentTarget.showPicker?.()}
            // колесо даты на iPhone шлёт change на каждый поворот: сохраняем, когда закрыли
            onBlur={(e) => {
              const v = e.target.value;
              if (v && v <= today() && v !== h.watchedOn) void onPatch(h, { watchedOn: v }, 'День изменён');
            }}
          />
        </label>
        <button type="button" className="ib" aria-label={`Удалить просмотр: ${day}`} onClick={() => onRemove(h)}><Icon name="trash" /></button>
      </span>
      {h.review && <div style={{ flexBasis: '100%', paddingRight: 12 }}><ReviewText body={h.review} spoiler={h.spoiler} /></div>}
    </div>
  );
}

function FilmSkeleton() {
  return (
    <div className="col" style={{ gap: 16 }} role="status" aria-label="Загружаем карточку">
      <div className="top">
        <div className="skel" style={{ width: 112, height: 168 }} />
        <div className="col grow" style={{ gap: 12 }}>
          <div className="skel" style={{ width: '90%', height: 28 }} />
          <div className="skel" style={{ width: '60%', height: 16 }} />
        </div>
      </div>
      <div className="skel" style={{ height: 232, borderRadius: 20 }} />
      <div className="skel" style={{ height: 48, borderRadius: 24 }} />
    </div>
  );
}
