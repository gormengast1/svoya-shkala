import { tr } from '../i18n.ts';

// Открыли с правкой, которую в прошлый раз не сохранили
export function Restored({ on, onReset }: { on: boolean; onReset: () => void }) {
  if (!on) return null;
  return (
    <div className="row" role="status">
      <span className="note grow">{tr('Здесь несохранённая правка')}</span>
      <button className="lk" onClick={onReset}>{tr('Вернуть как было')}</button>
    </div>
  );
}
