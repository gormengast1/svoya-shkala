import { useState } from 'react';
import { api } from '../api/index.ts';
import { needsInlineSecondary, useChrome } from '../chrome.tsx';
import { country, longDate, num, plural, rating, runtime } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Histogram } from '../ui/Histogram.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';

export function Film({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const d = useLoad(() => api.work(id), [id]);
  const [wantBusy, setWantBusy] = useState(false);
  const c = d.data;
  const seen = (c?.my.history.length ?? 0) > 0;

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
      toast({ text: e instanceof Error ? e.message : 'Не получилось' });
    } finally {
      setWantBusy(false);
    }
  }

  const secondary = c && !seen ? { text: c.want ? 'В «Хочу» ✓' : 'Хочу', onClick: toggleWant, disabled: wantBusy } : null;
  useChrome({
    back: nav.pop,
    main: c ? { text: seen ? 'Записать снова' : 'Записать', onClick: () => nav.log(id) } : null,
    secondary: needsInlineSecondary ? null : secondary,
  });

  if (d.error && !c) return <main className="screen"><ErrorBox error={d.error} retry={d.reload} /></main>;
  if (!c) return <main className="screen"><Skeleton rows={3} /></main>;

  const w = c.work;
  const last = c.my.history[0];
  const prevRated = c.my.history.find((h, i) => i > 0 && h.rating != null);
  const total = c.my.scale?.reduce((a, b) => a + b, 0) ?? 0;

  return (
    <main className="screen">
      <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Poster title={c.title} path={w.posterPath} w={104} label />
        <div className="col grow" style={{ gap: 8 }}>
          <h1 className="D title-film">{c.title}</h1>
          <span className="sm t2 num">
            {[w.year, runtime(w.runtimeMin)].filter(Boolean).map((s, i) => (
              <span key={i}>
                {i > 0 && ' · '}
                <span className="seg">{s}</span>
              </span>
            ))}
          </span>
          {c.title !== w.originalTitle && <span className="sm t3">{w.originalTitle}</span>}
          {(w.genres?.length || w.countries?.length) && (
            <span className="sm t3">{[...(w.genres ?? []).slice(0, 2), ...(w.countries ?? []).slice(0, 2).map(country)].join(' · ')}</span>
          )}
        </div>
      </div>

      {needsInlineSecondary && secondary && (
        <button className="chip" aria-pressed={c.want} onClick={toggleWant} disabled={wantBusy} style={{ alignSelf: 'flex-start' }}>
          <Icon name={c.want ? 'want-solid' : 'want'} size={18} />
          {c.want ? 'В «Хочу»' : 'Хочу'}
        </button>
      )}

      {seen ? (
        <section aria-label="Твоя оценка" className="card">
          <h2 className="lb">
            Твоя оценка{last?.watchedOn ? ` · ${last.rewatch ? 'пересмотр ' : ''}${longDate(last.watchedOn)}` : ''}
          </h2>
          <div className="row" style={{ alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <span className="D num" style={{ fontSize: 36, lineHeight: '36px', color: 'var(--tomatoInk)' }}>{rating(c.my.rating)}</span>
            {c.my.label && <span>{c.my.label}</span>}
            {prevRated?.watchedOn && (
              <span className="sm t3 num" style={{ marginLeft: 'auto' }}>
                раньше {rating(prevRated.rating)}
              </span>
            )}
          </div>
          {c.my.scale && (
            <>
              <Histogram counts={c.my.scale} mark={c.my.rating} />
              <div className="between sm t3 num">
                <span>0,5</span>
                <span>
                  {num(total)} {plural(total, 'оценка', 'оценки', 'оценок')}
                </span>
                <span>5</span>
              </div>
            </>
          )}
          {c.my.history.length > 1 && (
            <span className="sm t2">
              Смотрел {c.my.history.length} {plural(c.my.history.length, 'раз', 'раза', 'раз')}
            </span>
          )}
        </section>
      ) : (
        <section className="card">
          <h2 className="lb">Ещё не смотрел</h2>
          <p className="t2 sm">Запиши — и оценка встанет на твою шкалу. Можно без оценки</p>
        </section>
      )}

      {c.overview && (
        <section className="section">
          <h2 className="lb">О фильме{c.overviewByAi ? ' · пересказ ИИ' : ''}</h2>
          <p className="t2">{c.overview}</p>
        </section>
      )}

      {c.community.watchers > 1 && c.community.average != null && (
        <div className="list-row short" style={{ borderTop: '1px solid var(--line)' }}>
          <Icon name="people" />
          <span className="grow">Средняя в Кинокубрике</span>
          <span className="sm t2 num">
            {rating(Math.round(c.community.average * 10) / 10)} · {c.community.watchers}{' '}
            {plural(c.community.watchers, 'человек', 'человека', 'человек')}
          </span>
        </div>
      )}

      {c.attribution && <p className="sm t3">{c.attribution}. Этот продукт использует TMDB API, но не одобрен TMDB</p>}
    </main>
  );
}
