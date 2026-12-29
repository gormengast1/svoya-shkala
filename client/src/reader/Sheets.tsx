import { useEffect, useRef } from 'react';
import { useChrome } from '../chrome.tsx';
import { tr } from '../i18n.ts';
import { haptic } from '../tg.ts';
import { Chips } from '../ui/Bits.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import type { Chapter } from './engine.ts';
import { fitSize, SIZE, type Edges, type Font, type Lines, type Paper, type Prefs } from './look.ts';

const PAPERS: (readonly [Paper, string])[] = [['auto', tr('Как в приложении')], ['light', tr('Светлая')], ['soft', tr('Серая')], ['dark', tr('Тёмная')], ['black', tr('Чёрная')]];
const FONTS: (readonly [Font, string])[] = [['lora', 'Lora'], ['inter', 'Inter'], ['book', tr('Как в книге')]];
const LINES: (readonly [Lines, string])[] = [['tight', tr('Плотно')], ['normal', tr('Обычно')], ['loose', tr('Свободно')]];
const EDGES: (readonly [Edges, string])[] = [['thin', tr('Узкие')], ['normal', tr('Обычные')], ['wide', tr('Широкие')]];

// Настройки чтения. Без затемнения: текст над листом меняется сразу
export function LookSheet({ prefs, onChange, onClose }: { prefs: Prefs; onChange: (p: Prefs) => void; onClose: () => void }) {
  useChrome({ back: onClose });
  const put = (p: Partial<Prefs>) => onChange({ ...prefs, ...p });
  const step = (n: number) => put({ size: fitSize(prefs.size + n * SIZE.step) });
  return (
    <Sheet label={tr('Настройки чтения')} onClose={onClose} clear>
      <SheetHead title={tr('Настройки чтения')} onClose={onClose} />
      <div className="size" role="group" aria-label={tr('Размер текста')}>
        <button className="btn" aria-label={tr('Мельче')} disabled={prefs.size <= SIZE.min} onClick={() => step(-1)}>{tr('Аа')}</button>
        <output aria-live="polite">{prefs.size}</output>
        <button className="btn" aria-label={tr('Крупнее')} style={{ fontSize: '1.25rem' }} disabled={prefs.size >= SIZE.max} onClick={() => step(1)}>{tr('Аа')}</button>
      </div>
      <div><h3 className="note">{tr('Тема')}</h3><Chips label={tr('Тема')} value={prefs.paper} options={PAPERS} onChange={(paper) => put({ paper })} /></div>
      <div><h3 className="note">{tr('Шрифт')}</h3><Chips label={tr('Шрифт')} value={prefs.font} options={FONTS} onChange={(font) => put({ font })} /></div>
      <div><h3 className="note">{tr('Строки')}</h3><Chips label={tr('Строки')} value={prefs.lines} options={LINES} onChange={(lines) => put({ lines })} /></div>
      <div><h3 className="note">{tr('Поля')}</h3><Chips label={tr('Поля')} value={prefs.edges} options={EDGES} onChange={(edges) => put({ edges })} /></div>
    </Sheet>
  );
}

export function Contents({ items, now, onPick, onClose }: { items: Chapter[]; now: string | null; onPick: (href: string) => void; onClose: () => void }) {
  useChrome({ back: onClose });
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => void row.current?.scrollIntoView({ block: 'center' }), []); // void: scrollIntoView бывает с обещанием
  const at = items.findIndex((c) => c.href === now);
  return (
    <Sheet label={tr('Оглавление')} onClose={onClose}>
      <SheetHead title={tr('Оглавление')} onClose={onClose} />
      <div className="list toc">
        {items.map((c, i) => (
          <button key={i} ref={i === at ? row : undefined} aria-current={i === at ? 'location' : undefined} onClick={() => (haptic.select(), onPick(c.href))}>
            <span className="grow t16" style={{ paddingLeft: c.depth * 16 }}>{c.label}</span>
            {i === at && <Icon name="check" />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
