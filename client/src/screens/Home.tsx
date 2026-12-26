import { useState } from 'react';
import { api, type DiaryItem, type TmdbLite } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Rail } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';
import { useToast } from '../ui/Toast.tsx';

export function Home() {
  const nav = useNav();
  useChrome({});
  const d = useLoad(async () => {
    const [diary, want, popular] = await Promise.all([
      api.diary(0),
      api.want(),
      api.popular().catch(() => ({ items: [] })), // без TMDB главная всё равно открывается
    ]);
    return { recent: [...api.pendingDiary(), ...diary.items], want: want.items, popular: popular.items };
  }, []);
  const year = new Date().getFullYear();

  if (!d.data) return <main className="screen">{d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />}</main>;
  const { recent, want, popular } = d.data;

  return (
    <main className="screen">
      {recent.length === 0 && want.length === 0 && <Welcome />}
      {popular.length > 0 && (
        <section className="section">
          <h1>Популярно на неделе</h1>
          <PopularHall items={popular} />
        </section>
      )}
      {recent.length > 0 &&
        (popular.length > 0 ? (
          <section className="section">
            <Head text="Недавно смотрел" onClick={() => nav.setTab('diary')} />
            <Rail items={recent.slice(0, 12).map((e) => ({ ...e, id: e.workId }))} />
          </section>
        ) : (
          <section className="section">
            <h1>Недавно смотрел</h1>
            <RecentHall items={recent.slice(0, 12)} />
          </section>
        ))}
      {want.length > 0 && (
        <section className="section">
          <Head text="Хочу посмотреть" onClick={() => nav.push({ name: 'want' })} />
          <Rail items={want.slice(0, 20)} />
        </section>
      )}
      {recent.length > 0 && (
        <section className="section">
          <Head text={`Итоги ${year}`} onClick={() => nav.push({ name: 'recap', year })} />
        </section>
      )}
    </main>
  );
}

function Head({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button className="head-row" onClick={onClick}>
      <h2>{text}</h2>
      <Icon name="chevron" size={20} />
    </button>
  );
}

function RecentHall({ items }: { items: DiaryItem[] }) {
  const nav = useNav();
  return (
    <div className="hall">
      {items.map((e) => (
        <button key={e.id} onClick={() => nav.push({ name: 'film', id: e.workId })}>
          <Poster title={e.title} path={e.poster} big />
          <span className="cap col" style={{ alignItems: 'center' }}>
            <b>{e.title}</b>
            <span className="note">{e.pending ? (e.refused ? 'не принято' : 'ждёт отправки') : dayLabel(e.watchedOn!)}</span>
            <Marks rating={e.rating} liked={e.liked} rewatch={e.rewatch} />
          </span>
        </button>
      ))}
    </div>
  );
}

function PopularHall({ items }: { items: TmdbLite[] }) {
  const nav = useNav();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function open(tmdbId: number) {
    setBusy(true);
    try {
      nav.push({ name: 'film', id: (await api.addTmdb(tmdbId)).id });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Не получилось открыть фильм' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hall" aria-busy={busy}>
      {items.map((w) => (
        <button key={w.tmdbId} disabled={busy} onClick={() => void open(w.tmdbId)}>
          <Poster title={w.title} path={w.poster} big />
          <span className="cap">
            <b style={{ display: 'block' }}>{w.title}</b>
            <span className="note">{w.year}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Welcome() {
  const nav = useNav();
  return (
    <div className="box">
      <h1>Перенеси фильмы из Letterboxd</h1>
      <p>Дневник, оценки, рецензии, любимые и «Хочу» переедут сюда</p>
      <button className="btn btn-main" onClick={() => nav.push({ name: 'import' })}>Перенести</button>
      <button className="link" onClick={() => nav.quickLog()}>Записать первый фильм</button>
    </div>
  );
}
