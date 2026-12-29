import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { dayLabel } from '../format.ts';
import { cardOf, useNav } from '../nav.tsx';
import { Marks } from '../ui/Marks.tsx';
import { authorOf, Poster } from '../ui/Poster.tsx';
import { ReviewText } from '../ui/ReviewText.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { tr } from '../i18n.ts';

export function Reviews() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.reviews(offset), []);
  return (
    <main className="screen">
      <h1>{tr('Рецензии')}</h1>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {d.items?.length === 0 && <Empty title={tr('Рецензий пока нет')}><p className="note">{tr('Напиши пару слов, когда записываешь фильм или книгу')}</p><button className="btn" onClick={() => nav.quickLog()}>{tr('Записать')}</button></Empty>}
      {d.items?.map((r) => (
        <article key={r.id} className="card">
          <button className="row" onClick={() => nav.push(cardOf(r, r.workId))}>
            <Poster title={r.title} path={r.poster} author={authorOf(r)} w={40} />
            <span className="grow col">
              <b className="t16">{r.title}</b>
              <span className="note">{[r.year, r.watchedOn && dayLabel(r.watchedOn)].filter(Boolean).join(', ')}</span>
              <Marks rating={r.rating} liked={r.liked} />
            </span>
          </button>
          <ReviewText body={r.body} spoiler={r.spoiler} />
          {!api.demo && <button className="link" onClick={() => nav.push({ name: 'picture', of: { kind: 'review', title: r.title, by: r.directors ?? [], year: r.year, poster: r.poster, rating: r.rating, body: r.body, spoiler: r.spoiler } })}>{tr('Картинка для истории')}</button>}
        </article>
      ))}
      {d.tail}
    </main>
  );
}
