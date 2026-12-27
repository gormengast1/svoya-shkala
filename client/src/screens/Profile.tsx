import { api, type Me } from '../api/index.ts';
import { resetDemo } from '../api/demo.ts';
import { books, films, num, plural, rating } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Bars } from '../ui/Bars.tsx';
import { LinkRow, Sec } from '../ui/Bits.tsx';
import { FilmTile } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ErrorBox, Skeleton } from '../ui/States.tsx';

export function Profile({ me }: { me: Me }) {
  const nav = useNav();
  const d = useLoad(async () => {
    const [profile, scale] = await Promise.all([api.profile(), api.scale()]);
    return { ...profile, scale };
  }, [], 'me');
  const year = new Date().getFullYear();
  const p = d.data;
  const now = p?.years.find((y) => y.year === year)?.n ?? 0;
  const read = p?.years.find((y) => y.year === year)?.books ?? 0;
  const counts = p?.scale.counts ?? [];
  const most = Math.max(0, ...counts);

  return (
    <main className="screen">
      <div className="row" style={{ gap: 16 }}>
        <span className="avatar" aria-hidden="true">{me.name.slice(0, 1)}</span>
        <div className="grow">
          <h1 className="t24">{me.name}</h1>
          {p && <p className="note">В {year} году: {[films(now), read > 0 && books(read)].filter(Boolean).join(' и ')}</p>}
        </div>
        <button className="ib edge" style={{ marginBottom: 'auto', marginTop: -4 }} aria-label="Настройки" onClick={() => nav.push({ name: 'settings' })}><Icon name="settings" /></button>
      </div>

      {!p && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={4} />)}
      {p && (
        <>
          <div className="nums">
            <button onClick={() => nav.push({ name: 'films' })}><b>{num(p.counts.films)}</b>посмотрел</button>
            <button onClick={() => nav.push({ name: 'want' })}><b>{num(p.counts.want)}</b>хочу</button>
            <button onClick={() => nav.push({ name: 'films', rating: 5 })}><b>{num(counts[9] ?? 0)}</b>{plural(counts[9] ?? 0, 'пятёрка', 'пятёрки', 'пятёрок')}</button>
          </div>

          <Sec title="Любимые фильмы" />
          {p.favorites.length > 0 ? (
            <div className="grid four">{p.favorites.map((w) => <FilmTile key={w.id} w={w} bare>{null}</FilmTile>)}</div>
          ) : (
            <p className="note">Выбери до четырёх: открой фильм, нажми «…» и отметь «В любимые»</p>
          )}

          {most > 0 && (
            <div className="card">
              <div className="row">
                <b className="grow">Мои оценки</b>
                {p.scale.mean != null && <span className="note">в среднем {rating(Math.round(p.scale.mean * 10) / 10)}</span>}
              </div>
              <Bars counts={counts} onPick={(r) => nav.push({ name: 'films', rating: r })} />
              <span className="note">Чаще всего ты ставишь {rating((counts.indexOf(most) + 1) / 2)}: {films(most)}</span>
            </div>
          )}

          <div className="list">
            <LinkRow icon="chart" text={`Итоги ${year}`} onClick={() => nav.push({ name: 'recap', year })} />
            {p.counts.books > 0 && <LinkRow icon="book" text="Прочитанные книги" note={books(p.counts.books)} onClick={() => nav.push({ name: 'library', shelf: 'done' })} />}
            <LinkRow icon="like" text="Нравится" note={films(p.counts.liked)} onClick={() => nav.push({ name: 'films', liked: true })} />
            <LinkRow icon="review" text="Рецензии" note={num(p.counts.reviews)} onClick={() => nav.push({ name: 'reviews' })} />
            <LinkRow icon="upload" text="Перенести из Letterboxd" onClick={() => nav.push({ name: 'import' })} />
          </div>
        </>
      )}

      {api.demo && (
        <div className="card">
          <p className="note">Это демо: записи хранятся только в этом браузере</p>
          <div className="btns"><button className="btn" onClick={() => (resetDemo(), location.reload())}>Сбросить демо</button></div>
        </div>
      )}
    </main>
  );
}
