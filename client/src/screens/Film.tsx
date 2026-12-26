import { useEffect, useRef, useState } from 'react';
import { api, type EntryPatch, type HistoryItem } from '../api/index.ts';
import { needsInlineSecondary, useChrome } from '../chrome.tsx';
import { country, dayLabel, plural, rating as fmt, runtime, today } from '../format.ts';
import { useActive, useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic, paintChrome } from '../tg.ts';
import { Icon } from '../ui/Icon.tsx';
import { Peers } from '../ui/Peers.tsx';
import { Pic } from '../ui/Pic.tsx';
import { ScaleInput } from '../ui/ScaleInput.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { usePosterLook } from '../ui/usePosterLook.ts';
import { stepIndex } from '@domain/scale.ts';

const SAVE_AFTER = 700; // палец ещё может ехать: сохраняем, когда остановился
const UNDO_FOR = 5000; // столько же висит тост с «Отменить»

const say = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function Film({ id, onPaintEnd }: { id: string; onPaintEnd: () => void }) {
  const nav = useNav();
  const toast = useToast();
  const active = useActive();
  const d = useLoad(() => api.work(id), [id]);
  const peers = useLoad(() => api.peers(id), [id]);
  const c = d.data;
  const look = usePosterLook(c?.work.posterPath);
  const [wantBusy, setWantBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const history = c?.my.history.filter((h) => h.id !== removing) ?? [];
  const seen = history.length > 0;
  const { value, set, original } = useRating(c, seen, toast);

  // шапка и низ Telegram продолжают экран
  useEffect(() => {
    if (!active || !c) return;
    paintChrome(look.top, look.bottom);
    return onPaintEnd;
  }, [active, !!c, look.top, look.bottom, onPaintEnd]);

  async function toggleWant() {
    if (!c) return;
    setWantBusy(true);
    try {
      await api.setWant(id, !c.want);
      haptic.ok();
      toast({ text: c.want ? 'Убрали из «Хочу»' : 'Добавили в «Хочу»', icon: c.want ? 'want' : 'want-solid' });
      bump();
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, 'Не получилось') });
    } finally {
      setWantBusy(false);
    }
  }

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

  const secondary = c && !seen ? { text: c.want ? 'В «Хочу» ✓' : 'Хочу', onClick: toggleWant, disabled: wantBusy } : null;
  const record = seen ? 'Записать снова' : value == null ? 'Записать просмотр' : `Записать · ${fmt(value)}`;
  useChrome({
    back: nav.pop,
    main: c ? { text: record, onClick: () => nav.log(id, seen ? null : value), tone: 'ink' } : null,
    secondary: needsInlineSecondary ? null : secondary,
  });

  if (!c) {
    return (
      <main className="film fc" style={look.style}>
        <div className="head">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <FilmSkeleton />}</div>
      </main>
    );
  }

  const w = c.work;
  const same = (value != null && peers.data?.[stepIndex(value)]) || [];
  const where = [w.genres?.slice(0, 2).join(', ').toLowerCase(), w.countries?.slice(0, 2).map(country).join(', ')].filter(Boolean).join(', ');
  const line = [c.title !== w.originalTitle ? w.originalTitle : null, w.year, runtime(w.runtimeMin)].filter(Boolean).join(', ');

  return (
    <main className="film fc" style={look.style}>
      {look.art && (
        <div className="art" aria-hidden="true">
          <i style={{ backgroundImage: `url(${look.art})` }} />
        </div>
      )}
      <div className="head">
        <div className="top">
          <Pic title={c.title} path={w.posterPath} className="poster-big" />
          <div className="mark">
            {seen && (
              <button
                type="button"
                className="heart"
                aria-pressed={c.my.liked}
                aria-label="Нравится"
                onClick={() => void setLiked(history, !c.my.liked, patch)}
              >
                <Icon name={c.my.liked ? 'like-solid' : 'like'} size={26} />
              </button>
            )}
            <span className={`bignum${value == null ? ' none' : ''}`}>{value != null ? fmt(value) : seen ? 'Без оценки' : 'Не смотрел'}</span>
          </div>
        </div>
        <h1 lang="ru">{c.title}</h1>
        <p className="facts">
          {w.directors?.length ? (
            <>
              {w.directors.join(', ')}
              <br />
            </>
          ) : null}
          <span>{line}</span>
          {where && (
            <>
              <br />
              <span>{where}</span>
            </>
          )}
        </p>
        {c.overview && <p className="about">{c.overview}</p>}
        {c.overview && c.overviewByAi && <p className="note">Пересказ ИИ</p>}
        {needsInlineSecondary && secondary && (
          <button className="link" aria-pressed={c.want} onClick={toggleWant} disabled={wantBusy}>
            {secondary.text}
          </button>
        )}
      </div>

      <section>
        <h2>Место на твоей шкале</h2>
        <ScaleInput counts={c.my.scale} saved={c.my.rating} value={value} onChange={set} />
        <div className="scale-links">
          {seen && value !== original && (
            <button type="button" className="link" onClick={() => set(original)}>
              {original == null ? 'Вернуть без оценки' : `Вернуть ${fmt(original)}`}
            </button>
          )}
          {value != null && value === (seen ? original : value) && (
            <button type="button" className="link" onClick={() => set(null)}>
              Убрать оценку
            </button>
          )}
        </div>
        <span className="sr" role="status">
          {value == null ? 'Без оценки' : `Оценка ${fmt(value)}`}
        </span>
      </section>

      {same.length > 0 && (
        <section style={{ paddingTop: 16 }}>
          <h2>Наравне с</h2>
          <Peers items={same} animateKey={value!} sub={(x) => x.year} onOpen={(x) => nav.push({ name: 'film', id: x.id })} />
        </section>
      )}

      {seen && (
        <section>
          <h2>{history.length > 1 ? `${history.length} ${plural(history.length, 'просмотр', 'просмотра', 'просмотров')}` : 'Просмотр'}</h2>
          {history.map((h) => (
            <div className="log-row" key={h.id}>
              <span>
                {h.watchedOn ? dayLabel(h.watchedOn) : 'Дата неизвестна'}
                <span className="note" style={{ display: 'block' }}>
                  {[h.rating != null ? `оценка ${fmt(h.id === c.my.ratedEntry && value != null ? value : h.rating)}` : 'без оценки', h.rewatch ? 'не в первый раз' : null]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              <span className="acts">
                <label className="link">
                  {h.watchedOn ? 'Сменить день' : 'Указать день'}
                  <input
                    type="date"
                    max={today()}
                    defaultValue={h.watchedOn ?? ''}
                    key={h.watchedOn}
                    aria-label={`День просмотра: ${h.watchedOn ? dayLabel(h.watchedOn) : 'неизвестен'}`}
                    // колесо даты на iPhone шлёт change на каждый поворот: сохраняем, когда закрыли
                    onBlur={(e) => {
                      const v = e.target.value;
                      if (v && v <= today() && v !== h.watchedOn) void patch(h, { watchedOn: v }, 'День изменён');
                    }}
                  />
                </label>
                <button type="button" className="link" onClick={() => remove(h)}>
                  Удалить
                </button>
              </span>
            </div>
          ))}
        </section>
      )}

      {c.more.length > 0 && (
        <section>
          <h2>{w.directors!.length > 1 ? 'Ещё у этих режиссёров' : 'Ещё у режиссёра'}</h2>
          <Peers items={c.more} sub={(x) => (x.rating != null ? `${x.year ?? ''}, твоя ${fmt(x.rating)}` : x.year)} onOpen={(x) => nav.push({ name: 'film', id: x.id })} />
        </section>
      )}

      {(c.attribution || (c.community.watchers > 1 && c.community.average != null)) && (
        <section className="note">
          {c.community.watchers > 1 && c.community.average != null && (
            <p>
              Средняя в Кинокубрике {fmt(Math.round(c.community.average * 10) / 10)}, {c.community.watchers}{' '}
              {plural(c.community.watchers, 'человек', 'человека', 'человек')}
            </p>
          )}
          {c.attribution && <p>{c.attribution}. Этот продукт использует TMDB API, но не одобрен TMDB</p>}
        </section>
      )}
    </main>
  );
}

// «Нравится» показываем на фильме, хранится оно на просмотрах: снимаем со всех, ставим на последний.
async function setLiked(history: HistoryItem[], on: boolean, patch: (h: HistoryItem, p: EntryPatch, done: string) => Promise<void>) {
  const targets = on ? history.slice(0, 1) : history.filter((h) => h.liked);
  await Promise.all(targets.map((h) => patch(h, { liked: on }, on ? 'Нравится' : 'Больше не «Нравится»')));
}

// Оценка на карточке. Просмотренный фильм: правим запись, чья оценка действует, с паузой на движение пальца.
// Не просмотренный: только выбор, он уходит в лист записи.
function useRating(c: Awaited<ReturnType<typeof api.work>> | null, seen: boolean, toast: ReturnType<typeof useToast>) {
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  const [original, setOriginal] = useState<number | null>(null);
  const job = useRef<{ timer: number; run: () => void } | null>(null);
  const saved = useRef<number | null | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  const visits = c?.my.history.map((h) => h.id).join() ?? null;

  // новая запись или удаление: точка возврата другая
  useEffect(() => {
    if (!c) return;
    setOriginal(c.my.rating);
    if (!job.current) setDraft(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visits]);

  // сервер прислал карточку после сохранения: дальше верим ей
  useEffect(() => {
    if (saved.current === undefined) return;
    const s = saved.current;
    saved.current = undefined;
    setDraft((x) => (x === s ? undefined : x));
  }, [c]);

  function set(v: number | null) {
    setDraft(v);
    if (!c || !seen) return;
    const target = c.my.ratedEntry ?? c.my.history[0]!.id;
    if (job.current) window.clearTimeout(job.current.timer);
    const run = () => {
      window.clearTimeout(timer);
      job.current = null;
      queue.current = queue.current.then(async () => {
        try {
          await api.patchEntry(target, { rating: v });
          saved.current = v;
        } catch (e) {
          haptic.fail();
          setDraft((x) => (x === v ? undefined : x));
          toast({ text: `Оценка не сохранилась. ${say(e, '')}`.trim() });
        }
        bump();
      });
    };
    const timer = window.setTimeout(run, SAVE_AFTER);
    job.current = { timer, run };
  }

  // ушли с экрана или свернули Telegram раньше паузы — сохраняем сразу
  useEffect(() => {
    const now = () => document.hidden && job.current?.run();
    document.addEventListener('visibilitychange', now);
    return () => {
      document.removeEventListener('visibilitychange', now);
      job.current?.run();
    };
  }, []);

  return { value: draft !== undefined ? draft : (c?.my.rating ?? null), set, original };
}

function FilmSkeleton() {
  return (
    <div role="status" aria-label="Загружаем карточку">
      <div className="skel" style={{ width: 164, height: 246 }} />
      <div className="skel" style={{ width: '70%', height: 32, marginTop: 24 }} />
      <div className="skel" style={{ width: '45%', height: 20, marginTop: 12 }} />
      <div className="skel" style={{ height: 72, marginTop: 16 }} />
    </div>
  );
}
