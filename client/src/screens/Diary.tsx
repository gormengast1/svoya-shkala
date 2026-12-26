import { api, type DiaryItem } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { MONTHS_NOM } from '../format.ts';
import { useNav } from '../nav.tsx';
import { bump } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';

function byMonth(items: DiaryItem[]) {
  const months: { key: string; label: string; items: DiaryItem[] }[] = [];
  for (const e of items) {
    const key = e.watchedOn?.slice(0, 7) ?? '';
    if (months.at(-1)?.key !== key) {
      const [y, m] = key.split('-').map(Number);
      months.push({ key, label: key ? `${MONTHS_NOM[m! - 1]} ${y}` : 'Без даты', items: [] });
    }
    months.at(-1)!.items.push(e);
  }
  return months;
}

export function Diary() {
  const nav = useNav();
  useChrome({});
  const d = usePages((offset) => api.diary(offset), []);
  const waiting = api.pendingDiary();
  const items = d.items && [...waiting, ...d.items].sort((a, b) => (b.watchedOn ?? '').localeCompare(a.watchedOn ?? ''));

  return (
    <main className="screen" style={{ gap: 0 }}>
      <h1 className="sr">Дневник</h1>
      {!items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={8} />)}
      {items?.length === 0 && (
        <Empty title="Дневник пуст">
          <p>Запиши фильм кнопкой «+» или перенеси историю из Letterboxd</p>
          <button className="btn" onClick={() => nav.push({ name: 'import' })}>Перенести</button>
        </Empty>
      )}

      {waiting.filter((e) => e.refused).map((e) => (
        <div key={e.id} className="box alert" role="alert">
          <p>«{e.title}» не записался: {e.refused}</p>
          <div className="row">
            <button className="btn" onClick={() => (api.retryPending(e.id), bump())}>Отправить ещё раз</button>
            <button className="btn" onClick={() => void api.deleteEntry(e.id).then(bump)}>Убрать</button>
          </div>
        </div>
      ))}

      {byMonth(items ?? []).map((g) => (
        <section key={g.key}>
          <h2 className="month">{g.label}</h2>
          {g.items.map((e, i) => (
            <button key={e.id} className="day" onClick={() => nav.push({ name: 'film', id: e.workId })}>
              {/* число один раз на день, как в календаре */}
              <span className="n">{e.watchedOn && e.watchedOn !== g.items[i - 1]?.watchedOn ? Number(e.watchedOn.slice(8)) : ''}</span>
              <Poster title={e.title} path={e.poster} w={44} />
              <span>
                <b>{e.title} <i>{e.year}</i></b>
                <Marks rating={e.rating} liked={e.liked} rewatch={e.rewatch} review={e.hasReview} inCinema={e.inCinema} />
              </span>
              {e.pending && <span className="note row" style={{ gap: 4 }}><Icon name="offline" size={18} />{e.refused ? 'не принято' : 'ждёт'}</span>}
            </button>
          ))}
        </section>
      ))}
      {d.tail && <div style={{ paddingTop: 24, display: 'grid' }}>{d.tail}</div>}
    </main>
  );
}
