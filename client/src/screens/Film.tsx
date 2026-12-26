import { useEffect, useRef, useState } from 'react';
import { api, type EntryPatch, type HistoryItem, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, dayLabel, plural, rating as fmt, runtime, today } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Bars } from '../ui/Bars.tsx';
import { Rail } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster, posterUrl } from '../ui/Poster.tsx';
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

  if (!c) return <main className="screen film">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <FilmSkeleton />}</main>;

  const w = c.work;
  const history = c.my.history.filter((h) => h.id !== removing);
  const seen = history.length > 0 || value != null;
  const wide = posterUrl(w.backdropPath, 'w780');
  const back = wide ?? posterUrl(w.posterPath);
  const facts = [
    c.title !== w.originalTitle ? w.originalTitle : null,
    w.year,
    runtime(w.runtimeMin),
    w.countries?.slice(0, 2).map(country).join(', '),
    w.genres?.slice(0, 2).join(', ').toLowerCase(),
  ].filter(Boolean);

  return (
    <>
      <main className="screen film">
        {back && (
          <div className={`back${wide ? '' : ' soft'}`} aria-hidden="true">
            <img src={back} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />
          </div>
        )}
        <header className={`hero${wide ? ' wide' : ''}`}>
          <Poster title={c.title} path={w.posterPath} big />
          <h1 lang="ru">{c.title}</h1>
          {!!w.directors?.length && <p className="by">{w.directors.join(', ')}</p>}
          <p className="note" style={{ marginTop: 4 }}>{facts.join(' · ')}</p>
        </header>

        <button className={`state${seen ? '' : ' first'}`} aria-haspopup="dialog" onClick={() => setSheet(true)}>
          {seen ? (
            <>
              <span>{value == null ? 'Смотрел, без оценки' : 'Твоя оценка'}</span>
              <Marks rating={value} liked={c.my.liked} size={16} />
              <Icon name="more" />
            </>
          ) : (
            <>{c.want && <Icon name="want-solid" size={20} />}Оценить или записать</>
          )}
        </button>

        {c.overview && (
          <div style={{ marginTop: -16 }}>
            <p className={`about${whole ? '' : ' cut'}`}>{c.overview}</p>
            {!whole && c.overview.length > 130 && <button className="link" onClick={() => setWhole(true)}>Полностью</button>}
            {c.overviewByAi && <p className="note">Пересказ ИИ</p>}
          </div>
        )}

        {history.length > 0 && (
          <section>
            <h2>{history.length > 1 ? `${history.length} ${plural(history.length, 'просмотр', 'просмотра', 'просмотров')}` : 'Просмотр'}</h2>
            {history.map((h) => (
              <Visit key={h.id} h={h} rating={h.id === c.my.ratedEntry ? value : h.rating} onPatch={patch} onRemove={remove} />
            ))}
          </section>
        )}

        {c.my.scale.some(Boolean) && value != null && (
          <section className="section">
            <h2>Среди твоих оценок</h2>
            <Bars counts={c.my.scale} on={value} onPick={(r) => nav.push({ name: 'films', rating: r })} />
          </section>
        )}

        {c.more.length > 0 && (
          <section className="section">
            <h2>{w.directors!.length > 1 ? 'Ещё у этих режиссёров' : 'Ещё у режиссёра'}</h2>
            <Rail items={c.more} />
          </section>
        )}

        {c.community.watchers > 1 && c.community.average != null && (
          <p className="note center">
            Средняя в Кинокубрике {fmt(Math.round(c.community.average * 10) / 10)}, {c.community.watchers}{' '}
            {plural(c.community.watchers, 'человек', 'человека', 'человек')}
          </p>
        )}
        {c.attribution && <p className="note center">{c.attribution}</p>}
      </main>
      {sheet && <FilmSheet id={id} c={c} value={value} onRate={set} onPatch={patch} onClose={() => setSheet(false)} />}
    </>
  );
}

function Visit({ h, rating, onPatch, onRemove }: {
  h: WorkCard['my']['history'][number];
  rating: number | null;
  onPatch: (h: HistoryItem, p: EntryPatch, done: string) => Promise<void>;
  onRemove: (h: HistoryItem) => void;
}) {
  const day = h.watchedOn ? dayLabel(h.watchedOn) : 'День не указан';
  return (
    <div className="visit">
      <span className="col" style={{ gap: 6 }}>
        {day}
        <Marks rating={rating} liked={h.liked} rewatch={h.rewatch} inCinema={h.inCinema} />
      </span>
      <span className="acts">
        <label>
          <Icon name="diary" size={20} />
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
        <button type="button" aria-label={`Удалить просмотр: ${day}`} onClick={() => onRemove(h)}>
          <Icon name="close" size={20} />
        </button>
      </span>
      {h.review && <ReviewText body={h.review} spoiler={h.spoiler} />}
    </div>
  );
}

function FilmSkeleton() {
  return (
    <div className="hero" role="status" aria-label="Загружаем карточку">
      <div className="skel" style={{ width: 172, height: 258 }} />
      <div className="skel" style={{ width: '70%', height: 36, marginTop: 24 }} />
      <div className="skel" style={{ width: '45%', height: 20, marginTop: 12 }} />
      <div className="skel" style={{ width: '100%', height: 56, borderRadius: 28, marginTop: 28 }} />
    </div>
  );
}
