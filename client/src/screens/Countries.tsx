import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { country, films, num, plural } from '../format.ts';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { useLoad } from '../store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { WorldMap } from '../ui/WorldMap.tsx';

const countries = (n: number) => `${num(n)} ${plural(n, 'страна', 'страны', 'стран')}`;

// В профиле: сколько стран и карта. Вся карточка ведёт на экран со списком
export function CountriesCard() {
  const nav = useNav();
  const d = useLoad(() => api.countries(), [], 'countries');
  const list = d.data?.items ?? [];
  if (list.length < 2) return null; // одну страну картой не показать
  return (
    <button type="button" className="card map-card" onClick={() => nav.push({ name: 'countries' })}>
      <span className="row"><b className="grow">{countries(list.length)}</b><Icon name="chevron" size={16} /></span>
      <WorldMap items={list} />
      <span className="note">{tr('Чаще всего {0}', list.slice(0, 3).map((c) => country(c.code)).join(', '))}</span>
    </button>
  );
}

// Страны всего, что посмотрел: карта и тот же список словами
export function Countries() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = useLoad(() => api.countries(), [], 'countries');
  const open = (code: string) => nav.push({ name: 'films', country: code });
  const items = d.data?.items;
  return (
    <main className="screen">
      <h1>{items?.length ? countries(items.length) : tr('Страны')}</h1>
      {!d.data && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={5} />)}
      {items?.length === 0 && (
        <Empty title={tr('Карта пока пустая')}>
          <p className="note">{tr('Запиши фильм, и его страна закрасится')}</p>
          <button className="btn" onClick={() => nav.push({ name: 'search', kind: 'film' })}>{tr('Найти фильм')}</button>
        </Empty>
      )}
      {!!items?.length && (
        <>
          <WorldMap items={items} onOpen={open} />
          <div className="list">
            {items.map((c) => (
              <button key={c.code} type="button" onClick={() => open(c.code)}>
                <span className="grow"><span className="t16" style={{ display: 'block' }}>{country(c.code)}</span><span className="note">{films(c.n)}</span></span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
        </>
      )}
      {!!d.data?.unknown && <p className="note">{tr('Страна пока неизвестна: {0}', films(d.data.unknown))}</p>}
    </main>
  );
}
