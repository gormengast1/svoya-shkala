import type { ReactNode } from 'react';
import { tr } from '../i18n.ts';

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="col" style={{ gap: 16 }} role="status" aria-label={tr('Загружаем')}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="row">
          <div className="skel" style={{ width: 40, height: 60 }} />
          <div className="col grow" style={{ gap: 8 }}>
            <div className="skel" style={{ height: 16, width: `${70 - (i % 4) * 10}%` }} />
            <div className="skel" style={{ height: 12, width: '30%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GridSkeleton() {
  return (
    <div className="grid" role="status" aria-label={tr('Загружаем')}>
      {Array.from({ length: 12 }, (_, i) => <div key={i} className="skel" style={{ aspectRatio: '2/3' }} />)}
    </div>
  );
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="box" role="alert">
      <p>{error instanceof Error ? error.message : tr('Не получилось загрузить. Проверь интернет и попробуй ещё раз')}</p>
      {retry && <button className="btn" onClick={retry}>{tr('Загрузить ещё раз')}</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="box">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
