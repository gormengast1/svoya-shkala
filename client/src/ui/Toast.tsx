import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../i18n.ts';
import { Icon } from './Icon.tsx';
import type { IconName } from '../icons-data.ts';

interface ToastSpec {
  text: string;
  icon?: IconName;
  bad?: boolean; // не получилось: висит, пока не закроют, иначе человек её пропустит
  action?: { text: string; onClick: () => void }; // «Вернуть» уходит через 5 секунд, дальше есть «Недавно удалённое»
}

const Ctx = createContext<(t: ToastSpec) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastHost({ children, low }: { children: ReactNode; low: boolean }) {
  const [t, setT] = useState<(ToastSpec & { key: number }) | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((spec: ToastSpec) => {
    window.clearTimeout(timer.current);
    setT({ ...spec, key: Date.now() });
    if (!spec.bad) timer.current = window.setTimeout(() => setT(null), spec.action ? 5000 : 3000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Сообщение без кнопки уходит с первым касанием: иначе оно закрывает открытый лист
  useEffect(() => {
    if (!t || t.action || t.bad) return;
    const off = () => setT(null);
    window.addEventListener('pointerdown', off, true);
    return () => window.removeEventListener('pointerdown', off, true);
  }, [t]);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t && (
        <div key={t.key} role={t.bad ? 'alert' : 'status'} className={`toast${low ? ' low' : ''}`}>
          {(t.icon || t.bad) && <Icon name={t.icon ?? 'alert'} size={20} />}
          <span className="grow">{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.onClick();
                setT(null);
              }}
            >
              {t.action.text}
            </button>
          )}
          {t.bad && <button className="ib" aria-label={tr('Закрыть')} onClick={() => setT(null)}><Icon name="close" size={20} /></button>}
        </div>
      )}
    </Ctx.Provider>
  );
}
