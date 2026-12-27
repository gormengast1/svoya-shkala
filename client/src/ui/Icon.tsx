import { ICONS, type IconName } from '../icons-data.ts';

export function Icon({ name, size = 24, fill = false }: { name: IconName; size?: number; fill?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={size < 20 ? 2.25 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: 'none', display: 'block' }}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
