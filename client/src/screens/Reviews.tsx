import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel } from '../format.ts';
import { useNav } from '../nav.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { ReviewText } from '../ui/ReviewText.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';

export function Reviews() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.reviews(offset), []);
  return (
    <main className="screen" style={{ gap: 24 }}>
      <h1>Рецензии</h1>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {d.items?.length === 0 && <Empty title="Рецензий пока нет"><p>Напиши пару слов, когда записываешь фильм</p></Empty>}
      {d.items?.map((r) => (
        <article key={r.id} className="col" style={{ gap: 12 }}>
          <button className="row" style={{ textAlign: 'left' }} onClick={() => nav.push({ name: 'film', id: r.workId })}>
            <Poster title={r.title} path={r.poster} w={52} />
            <span className="grow col" style={{ gap: 6 }}>
              <b style={{ fontWeight: 500 }}>{r.title}</b>
              <span className="note">{[r.year, r.watchedOn && dayLabel(r.watchedOn)].filter(Boolean).join(', ')}</span>
              <Marks rating={r.rating} liked={r.liked} />
            </span>
          </button>
          <ReviewText body={r.body} spoiler={r.spoiler} />
        </article>
      ))}
      {d.tail}
    </main>
  );
}
