import { useState } from 'react';
import { api, type TmdbLite } from '../api/index.ts';
import { films, num, span } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { LinkRow, SearchHead, Sec } from '../ui/Bits.tsx';
import { Rail } from '../ui/Grid.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { freeTime, Ruler } from '../ui/Ruler.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';
import { titleLang, tr } from '../i18n.ts';

export function Home() {
  const nav = useNav();
  const d = useLoad(async () => {
    const [diary, want, popular, scale] = await Promise.all([
      api.diary({ limit: 40 }),
      api.want(),
      api.popular().catch(() => ({ items: [] })), // без TMDB главная всё равно открывается
      api.scale(),
    ]);
    return { diary: diary.items, want: want.items, popular: popular.items, fives: scale.counts[9] ?? 0, rated: scale.state.total };
  }, [], 'home');

  if (!d.data) {
    return (
      <main className="screen">
        <h1>{tr('Кино')}</h1>
        {d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />}
      </main>
    );
  }
  const { diary, want, popular, fives, rated } = d.data;
  // один фильм один раз: пересмотр не должен стоять рядом с собой
  const recent = [...new Map([...api.pendingDiary(), ...diary].filter((e) => e.kind !== 'book').reverse().map((e) => [e.workId, { ...e, id: e.workId }])).values()].reverse();
  const minutes = freeTime.get();
  const fit = want.filter((w) => w.runtime && w.runtime <= minutes).length;

  return (
    <main className="screen">
      <SearchHead title={tr('Кино')} kind="film" />
      {recent.length === 0 && want.length === 0 && rated === 0 && <Welcome />}
      {want.length > 0 && (
        <>
          <Sec title={tr('Хочу посмотреть')} link={tr('Все {0}', num(want.length))} onClick={() => nav.push({ name: 'want' })} />
          <Rail items={want.slice(0, 14)} />
          <button className="card" onClick={() => nav.push({ name: 'time' })}>
            <span className="note">{tr('Сколько есть времени?')}</span>
            <span className="row" style={{ marginTop: -8, alignItems: 'baseline' }}>
              <span className="serif t24 grow">{span(minutes)}</span>
              <span className="m">{fit ? tr('{0} успеешь', films(fit)) : tr('Подобрать фильм')}</span>
            </span>
            <Ruler value={minutes} />
          </button>
        </>
      )}
      {recent.length > 0 && (
        <>
          <Sec title={tr('Недавно смотрел')} link={tr('Дневник')} onClick={() => nav.setTab('diary')} />
          <Rail
            items={recent.slice(0, 12)}
            note={(e) => (e.pending ? <span className="note">{e.refused ? tr('не принято') : tr('ждёт отправки')}</span> : <Marks rating={e.rating} size={12} />)}
          />
        </>
      )}
      {popular.length > 0 && <Popular items={popular} />}
      {(rated > 0 || want.length > 0) && (
        <>
          <Sec title={tr('Списки')} />
          <div className="list">
            {fives > 0 && <LinkRow icon="star" text={tr('Мои пятёрки')} note={films(fives)} onClick={() => nav.push({ name: 'films', rating: 5 })} />}
            <LinkRow icon="rewatch" text={tr('Пересматриваю')} note={tr('Два раза и больше')} onClick={() => nav.push({ name: 'films', again: true })} />
            {want.length > 0 && <LinkRow icon="clock" text={tr('Короткие, до 100 минут')} note={tr('Из «Хочу посмотреть»')} onClick={() => nav.push({ name: 'want', short: true })} />}
          </div>
        </>
      )}
    </main>
  );
}

function Popular({ items }: { items: TmdbLite[] }) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function open(tmdbId: number) {
    setBusy(true);
    try {
      nav.push({ name: 'film', id: (await api.addTmdb(tmdbId)).id });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : tr('Не получилось открыть фильм') });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Sec title={tr('Популярно на неделе')} />
      <div className="rail" aria-busy={busy}>
        {items.map((w) => (
          <button key={w.tmdbId} className="tile" disabled={busy} onClick={() => void open(w.tmdbId)}>
            <Poster title={w.title} path={w.poster} big />
            <b lang={titleLang}>{w.title}</b>
            <span className="note">{w.year}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function Welcome() {
  const nav = useNav();
  return (
    <div className="card">
      <h2>{tr('Перенеси фильмы из Letterboxd')}</h2>
      <p className="note">{tr('Дневник, оценки, рецензии, любимые и «Хочу посмотреть» переедут одним файлом.')}</p>
      <div className="btns"><button className="btn btn-main" onClick={() => nav.push({ name: 'import' })}>{tr('Перенести')}</button></div>
      <div className="btns"><button className="btn" onClick={() => nav.quickLog()}>{tr('Записать первый фильм')}</button></div>
    </div>
  );
}
