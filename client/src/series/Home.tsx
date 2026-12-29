import { api, type MySeries, type SeriesShelf } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { num, shows } from '../format.ts';
import { titleLang, tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useParam } from '../place.ts';
import { useLoad } from '../store.ts';
import { Chips, Sec } from '../ui/Bits.tsx';
import { Grid, Rail } from '../ui/Grid.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from '../ui/Marks.tsx';
import { Poster } from '../ui/Poster.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { TmdbFilms } from '../ui/TmdbRail.tsx';
import { epCode, epName, leftText, soonText, STATUS, useMark } from './bits.tsx';

const byLast = (a: MySeries, b: MySeries) => b.at.localeCompare(a.at);

// «Кино» → «Сериалы». Главный вопрос: что смотреть дальше; главное действие: отметить серию
export function SeriesHome() {
  const nav = useNav();
  const d = useLoad(async () => (await api.series.mine()).items, [], 'series');
  const top = useLoad(async () => (await api.series.popular()).items, []);
  const { busy, mark } = useMark();
  if (!d.data) return d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />;
  const all = [...d.data].sort(byLast);
  const now = all.filter((w) => w.status === 'in_progress' && w.next);
  const soon = all.filter((w) => w.soon?.airDate && w.status !== 'dropped' && w.status !== 'paused').sort((a, b) => a.soon!.airDate!.localeCompare(b.soon!.airDate!));
  const shelf = (status: SeriesShelf) => {
    const items = all.filter((w) => w.status === status);
    if (!items.length) return null;
    return (
      <section key={status} className="col" style={{ gap: 16 }}>
        <Sec title={STATUS.find(([s]) => s === status)![1]} link={tr('Все {0}', num(items.length))} onClick={() => nav.push({ name: 'shows', status })} />
        <Rail items={items.slice(0, 14)} note={(w) => <Under w={w} />} />
      </section>
    );
  };
  return (
    <>
      {all.length === 0 && (
        <Empty title={tr('Что смотришь сейчас?')}>
          <p className="note">{tr('Найди сериал и отметь последнюю серию. Дальше покажем, какая следующая и когда выйдут новые.')}</p>
          <button className="btn btn-main" onClick={() => nav.push({ name: 'search', kind: 'series' })}>{tr('Найти сериал')}</button>
        </Empty>
      )}
      {now.length > 0 && (
        <>
          <Sec title={tr('Дальше смотреть')} />
          <div className="list" aria-busy={busy}>
            {now.map((w) => (
              <div key={w.id}>
                <button className="row grow" onClick={() => nav.push({ name: 'film', id: w.id })}>
                  <Poster title={w.title} path={w.poster} w={48} />
                  <span className="col grow" style={{ gap: 4 }}>
                    <b className="t16" lang={titleLang}>{w.title}</b>
                    <span className="note">{epName(w.next!)}</span>
                    <span className="pb" aria-hidden="true"><i style={{ width: `${(w.seen / Math.max(1, w.aired)) * 100}%` }} /></span>
                    <span className="note">{leftText(w.left)}</span>
                  </span>
                </button>
                <button className="ib check" disabled={busy} aria-label={tr('Отметить: {0}, {1}', w.title, epCode(w.next!))} onClick={() => void mark(w.id, w.title, w.next!)}><Icon name="check" /></button>
              </div>
            ))}
          </div>
        </>
      )}
      {soon.length > 0 && (
        <>
          <Sec title={tr('Скоро выйдут')} />
          <div className="list">
            {soon.slice(0, 8).map((w) => (
              <button key={w.id} onClick={() => nav.push({ name: 'film', id: w.id })}>
                <Poster title={w.title} path={w.poster} w={40} />
                <span className="col grow" style={{ gap: 0 }}>
                  <b className="t16" lang={titleLang}>{w.title}</b>
                  <span className="note">{epCode(w.soon!)}</span>
                  <span className="note">{soonText(w.soon!.airDate!)}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {shelf('want')}
      {!!top.data?.length && (
        <>
          <Sec title={tr('Популярно на неделе')} />
          <TmdbFilms items={top.data} kind="series" />
        </>
      )}
      {shelf('paused')}
      {shelf('done')}
      {shelf('dropped')}
    </>
  );
}

const Under = ({ w }: { w: MySeries }) => (w.rating != null ? <Marks rating={w.rating} size={12} /> : <span className="note">{w.seen > 0 && w.seen < w.aired ? tr('{0} из {1}', num(w.seen), num(w.aired)) : w.year}</span>);

// Полка целиком: переключаются здесь же, не выходя назад
export function Shows({ status }: { status: SeriesShelf }) {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(async () => (await api.series.mine()).items, [], 'series');
  const [on, setOn] = useParam<SeriesShelf>('shelf', status, STATUS.map(([s]) => s));
  const all = [...(d.data ?? [])].sort(byLast);
  const items = all.filter((w) => w.status === on);
  const options = STATUS.filter(([s]) => s === on || all.some((w) => w.status === s));
  return (
    <main className="screen">
      <h1>{tr('Сериалы')}</h1>
      {!d.data ? (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />) : (
        <>
          <Chips label={tr('Полка')} value={on} options={options} onChange={setOn} />
          <p className="note">{shows(items.length)}</p>
          {items.length > 0
            ? <Grid items={items} note={(w) => <Under w={w} />} />
            : <Empty title={tr('Здесь пусто')}><p className="note">{tr('Полку можно поменять на карточке сериала')}</p><button className="btn" onClick={() => nav.push({ name: 'search', kind: 'series' })}>{tr('Найти сериал')}</button></Empty>}
        </>
      )}
    </main>
  );
}
