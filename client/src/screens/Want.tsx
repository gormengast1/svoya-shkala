import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num, plural } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';

export function Want() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.want(), []);
  const n = d.data?.items.length ?? 0;

  return (
    <main className="screen">
      <div className="between">
        <h1 className="D h1">Хочу</h1>
        {n > 0 && <span className="sm t3 num">{num(n)} {plural(n, 'фильм', 'фильма', 'фильмов')}</span>}
      </div>
      {d.error && !d.data ? <ErrorBox error={d.error} retry={d.reload} /> : null}
      {!d.data && !d.error ? <Skeleton rows={3} /> : null}
      {d.data && n === 0 && (
        <Empty title="Пока пусто">
          <p className="t2 sm">Нажми «Хочу» на карточке фильма, и он появится здесь и на главной</p>
        </Empty>
      )}
      {n > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))', gap: 12 }}>
          {d.data!.items.map((w) => (
            <button
              key={w.id}
              onClick={() => nav.push({ name: 'film', id: w.id })}
              className="col"
              style={{ gap: 4, border: 0, padding: 0, background: 'none', textAlign: 'left', minWidth: 0 }}
            >
              <Poster title={w.title} path={w.poster} w={88} label />
              <span className="sm t2 ell" style={{ maxWidth: '100%' }}>{w.title}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
