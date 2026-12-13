import type { ReactNode } from 'react';

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="col" style={{ gap: 12 }} aria-busy="true" aria-label="Загружаем">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="row">
          <div className="skel" style={{ width: 32, height: 48, borderRadius: 4 }} />
          <div className="col grow" style={{ gap: 6 }}>
            <div className="skel" style={{ height: 14, width: `${70 - i * 8}%` }} />
            <div className="skel" style={{ height: 10, width: '30%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Что-то пошло не так';
  return (
    <div className="card" role="alert">
      <p>{msg}</p>
      {retry && (
        <button className="btn" onClick={retry} style={{ alignSelf: 'flex-start' }}>
          Ещё раз
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card" style={{ alignItems: 'flex-start', gap: 12 }}>
      <h2 className="D" style={{ fontSize: 22, lineHeight: '24px' }}>{title}</h2>
      {children}
    </div>
  );
}
