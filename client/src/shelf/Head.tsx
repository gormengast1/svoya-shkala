import { num } from '../format.ts';
import { tr } from '../i18n.ts';
import { Icon } from '../ui/Icon.tsx';

// Заголовок раздела на тонкой линии: сколько внутри и «+», чтобы добавить прямо сюда
export function Head({ title, n, onAll, add, onAdd }: { title: string; n?: number; onAll?: () => void; add?: string; onAdd?: () => void }) {
  return (
    <div className="sec ruled">
      <h2>{title}</h2>
      {onAll ? <button className="lk" onClick={onAll}>{tr('Все {0}', num(n!))}</button> : n != null && n > 1 && <span className="note">{num(n)}</span>}
      {onAdd && <button className="ib" aria-label={add} onClick={onAdd}><Icon name="plus" /></button>}
    </div>
  );
}
