import { api, type Me } from '../api/index.ts';
import { resetDemo } from '../api/demo.ts';
import { useChrome } from '../chrome.tsx';
import { num, rating } from '../format.ts';
import { useNav, type Route } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Bars } from '../ui/Bars.tsx';
import { Grid } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

export function Profile({ me }: { me: Me }) {
  const nav = useNav();
  useChrome({});
  const d = useLoad(async () => {
    const [profile, scale, last] = await Promise.all([api.profile(), api.scale(), api.films({ sort: 'recent' }, 0)]);
    return { ...profile, scale, last: last.items.slice(0, 4) };
  }, []);
  const year = new Date().getFullYear();
  const c = d.data?.counts;

  return (
    <main className="screen">
      <header>
        <span className="avatar" aria-hidden="true">{me.name.slice(0, 1)}</span>
        <h1>{me.name}</h1>
      </header>

      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />)}
      {d.data && c && (
        <>
          <section className="section">
            <h2>Любимые фильмы</h2>
            {d.data.favorites.length > 0 ? (
              <Grid items={d.data.favorites} />
            ) : (
              <p className="note">Выбери до четырёх: открой фильм, нажми на свою оценку и отметь «В любимые»</p>
            )}
          </section>

          {d.data.last.length > 0 && (
            <section className="section">
              <h2>Последние</h2>
              <Grid items={d.data.last} />
            </section>
          )}

          {d.data.scale.state.total > 0 && (
            <section className="section">
              <div className="head-row">
                <h2>Оценки</h2>
                {d.data.scale.mean != null && <span className="note">в среднем {rating(Math.round(d.data.scale.mean * 10) / 10)}</span>}
              </div>
              <Bars counts={d.data.scale.counts} onPick={(r) => nav.push({ name: 'films', rating: r })} />
            </section>
          )}

          <nav className="rows" aria-label="Разделы профиля">
            <Row text="Фильмы" n={c.films} to={{ name: 'films' }} />
            <Row text="Дневник" n={c.diary} onClick={() => nav.setTab('diary')} />
            <Row text="Рецензии" n={c.reviews} to={{ name: 'reviews' }} />
            <Row text="Хочу посмотреть" n={c.want} to={{ name: 'want' }} />
            <Row text="Нравится" n={c.liked} to={{ name: 'films', liked: true }} />
            <Row text={`Итоги ${year}`} to={{ name: 'recap', year }} />
            <Row text="Перенос из Letterboxd" to={{ name: 'import' }} />
          </nav>
        </>
      )}

      {api.demo && (
        <div className="box">
          <p className="note">Это демо: записи хранятся только в этом браузере</p>
          <button className="btn" onClick={() => (resetDemo(), location.reload())}>Сбросить демо</button>
        </div>
      )}
      <p className="note center">Данные о фильмах: TMDB. Продукт использует TMDB API, но не одобрен TMDB</p>
    </main>
  );
}

function Row({ text, n, to, onClick }: { text: string; n?: number; to?: Route; onClick?: () => void }) {
  const nav = useNav();
  return (
    <button className="item" onClick={onClick ?? (() => nav.push(to!))}>
      <span className="grow">{text}</span>
      {n != null && <span className="note">{num(n)}</span>}
      <Icon name="chevron" size={20} />
    </button>
  );
}
