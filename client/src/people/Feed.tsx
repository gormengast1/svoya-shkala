import { api } from '../api/index.ts';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { useNav } from '../nav.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Empty, ErrorBox, Skeleton } from '../ui/States.tsx';
import { usePages } from '../ui/usePages.tsx';
import { CardItem } from './bits.tsx';

export function Feed() {
  const nav = useNav();
  useChrome({ back: nav.pop });
  const d = usePages((offset) => api.people.feed(offset), []);
  return (
    <main className="screen">
      <div className="row">
        <h1 className="grow">{tr('Лента')}</h1>
        <button className="ib" style={{ margin: '-4px -12px -4px 0' }} aria-label={tr('Найти людей')} onClick={() => nav.push({ name: 'people' })}><Icon name="search" /></button>
      </div>
      {!d.items && (d.error ? <ErrorBox error={d.error} retry={d.reload} /> : <Skeleton rows={6} />)}
      {d.items?.length === 0 && (
        <Empty title={tr('Пока тихо')}>
          <p className="note">{tr('Здесь будут записи тех, на кого ты подпишешься')}</p>
          <button className="btn btn-main" onClick={() => nav.push({ name: 'people' })}>{tr('Найти людей')}</button>
        </Empty>
      )}
      {d.items?.map((c) => <CardItem key={c.id} c={c} />)}
      {d.tail}
    </main>
  );
}
