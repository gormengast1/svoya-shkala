import { useState } from 'react';
import { api, type WorkCard } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, endAt, num, plural, rating as fmt, runtime } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump, useLoad } from '../store.ts';
import { haptic } from '../tg.ts';
import { Chip, Sec } from '../ui/Bits.tsx';
import { Rail } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { RatingCard } from '../ui/RatingCard.tsx';
import { ErrorBox } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { FilmSheet } from './FilmSheet.tsx';
import { say, toggleLike, useHistory, Visit } from './history.tsx';
import { useRating } from './useRating.ts';
import { lang, titleLang, tr, trReady } from '../i18n.ts';

export function Film({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const d = useLoad(() => api.work(id), [id]);
  const c = d.data;
  const [sheet, setSheet] = useState(false);
  const [whole, setWhole] = useState(false);
  const { value, set } = useRating(id, c, toast);
  const peers = useLoad(() => api.peers(id), [id]);
  useChrome({ back: nav.pop });

  const { patch, remove, removing } = useHistory(toast, tr('Просмотр удалён'));

  if (!c) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <FilmSkeleton />}</main>;

  const w = c.work;
  const history = c.my.history.filter((h) => h.id !== removing);
  const seen = history.length > 0 || value != null;
  const facts = [w.year, runtime(w.runtimeMin), w.countries?.slice(0, 2).map(country).join(', ')].filter(Boolean).join(' · ');

  // по нескольким голосам средняя случайна; у TMDB шкала до 10, у нас до 5
  const others = w.vote && (w.votes ?? 0) >= 10 ? tr('Средняя в TMDB {0} из 5, оценок: {1}', fmt(Math.round(w.vote * 5) / 10), num(w.votes!)) : undefined;

  const like = () => toggleLike(c, history, patch, () => quiet(() => mark(id, c, value, true), tr('Нравится')));

  async function quiet(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      haptic.select();
      toast({ text: done });
    } catch (e) {
      haptic.fail();
      toast({ text: say(e, tr('Не получилось')) });
    }
    bump();
  }

  return (
    <>
      <main className="screen">
        <header className="top">
          <Poster title={c.title} path={w.posterPath} big w={112} />
          <div className="col grow" style={{ gap: 8 }}>
            <h1 className="t24" lang={titleLang}>{c.title}</h1>
            {c.title !== w.originalTitle && <p className="note">{w.originalTitle}</p>}
            {!!w.directors?.length && <p className="note">{w.directors.join(', ')}</p>}
            <p className="note">{facts}</p>
            {!seen && w.runtimeMin != null && <p className="note">{tr('Если начать сейчас, до {0}', endAt(w.runtimeMin))}</p>}
            {!seen && (
              <Chip on={c.want} onClick={() => void quiet(() => api.setWant(id, !c.want), c.want ? tr('Убрали из «Хочу посмотреть»') : tr('Добавили в «Хочу посмотреть»'))}>
                <Icon name={c.want ? 'check' : 'plus'} size={16} />{tr('Хочу посмотреть')}
              </Chip>
            )}
          </div>
          <button className="ib edge" aria-label={tr('Ещё')} aria-haspopup="dialog" onClick={() => setSheet(true)}><Icon name="more" /></button>
        </header>

        <RatingCard value={value} onChange={set} counts={c.my.scale} peers={peers.data} liked={c.my.liked} onLike={() => void like()} empty={seen ? tr('Смотрел, без оценки') : undefined} others={others} />

        <div className="btns">
          <button className="btn btn-main" onClick={() => nav.log(id)}>{seen ? tr('Записать ещё раз') : tr('Записать просмотр')}</button>
        </div>

        {c.overview && (
          <div>
            <p className={`text about${whole ? '' : ' cut'}`}>{c.overview}</p>
            {!whole && c.overview.length > 170 && <button className="link" onClick={() => setWhole(true)}>{tr('Полностью')}</button>}
            {lang !== 'ru' && c.overviewLang === 'ru' && <p className="note">{tr('Описание пока только на русском')}</p>}
            {c.overviewByAi && <p className="note">{tr('Пересказ ИИ')}</p>}
          </div>
        )}

        {history.length > 0 && (
          <>
            <Sec title={tr('Когда смотрел')} />
            <div className="list">
              {history.map((h, i) => (
                <Visit key={h.id} h={h} before={history[i + 1]?.watchedOn ?? null} rating={h.id === c.my.ratedEntry ? value : h.rating} onPatch={patch} onRemove={remove} />
              ))}
            </div>
          </>
        )}

        {c.more.length > 0 && (
          <>
            <Sec title={w.directors!.length > 1 ? tr('Ещё у этих режиссёров') : tr('Ещё: {0}', w.directors![0])} />
            <Rail items={c.more} note={(m) => (m.rating == null ? <span className="note">{m.year}</span> : <Marks rating={m.rating} size={12} />)} />
          </>
        )}

        {c.community.watchers > 1 && c.community.average != null && (
          <p className="note">
            {tr('Средняя в Кинокубрике {0}, {1}', fmt(Math.round(c.community.average * 10) / 10), c.community.watchers)}{' '}
            {plural(c.community.watchers, 'человек', 'человека', 'человек')}
          </p>
        )}
        {c.attribution && <p className="note">{trReady(c.attribution)}</p>}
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

export function FilmSkeleton() {
  return (
    <div className="col" style={{ gap: 16 }} role="status" aria-label={tr('Загружаем карточку')}>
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
