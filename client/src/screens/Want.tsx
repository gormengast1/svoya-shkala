import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num, plural } from '../format.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Grid } from '../ui/Grid.tsx';
import { Empty, ErrorBox, GridSkeleton } from '../ui/States.tsx';

export function Want() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.want(), []);
  const n = d.data?.items.length ?? 0;
  return (
    <main className="screen" style={{ gap: 12 }}>
      <h1>Хочу посмотреть</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <GridSkeleton />)}
      {d.data && n === 0 && <Empty title="Пока пусто"><p>Отметь «Хочу» на карточке фильма</p></Empty>}
      {n > 0 && (
        <>
          <p className="note center">{num(n)} {plural(n, 'фильм', 'фильма', 'фильмов')}</p>
          <Grid items={d.data!.items} />
        </>
      )}
    </main>
  );
}
