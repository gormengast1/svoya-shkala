// Постер TMDB или заглушка как на макетах: цвет по названию, круг и полоса, название внизу.
const COLORS = ['var(--butter)', 'var(--lime)', 'var(--lilac)', 'var(--tomato)', 'var(--ice)'];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export const posterUrl = (path: string | null, w: 'w185' | 'w342' = 'w185') =>
  path ? (/^(https?|data):/.test(path) ? path : `https://image.tmdb.org/t/p/${w}${path}`) : null;

export function Poster({ title, path, w, label = false, radius }: { title: string; path: string | null; w: number; label?: boolean; radius?: number }) {
  const h = Math.round(w * 1.5);
  const url = posterUrl(path, w > 120 ? 'w342' : 'w185');
  const r = radius ?? (w <= 40 ? 4 : w <= 56 ? 6 : 8);
  return (
    <div className="poster" style={{ width: w, height: h, borderRadius: r, background: COLORS[hash(title) % COLORS.length] }}>
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.display = 'none')} />
      ) : (
        <>
          <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
            <circle cx={w * 0.33} cy={h * 0.32} r={w * 0.2} fill="#161615" opacity=".85" />
            <rect x="0" y={h * 0.55} width={w} height={h * 0.1} fill="#161615" opacity=".15" />
          </svg>
          {label && w >= 64 && (
            <span className="D pt" style={w >= 100 ? { fontSize: 15, lineHeight: '15px' } : undefined}>
              {title}
            </span>
          )}
        </>
      )}
    </div>
  );
}
