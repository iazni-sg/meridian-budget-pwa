import { getBrandMonogram } from '../services/visualRegistry';

interface BrandMonogramBadgeProps {
  label: string;
  size?: number;
  rounded?: 'circle' | 'square';
  className?: string;
}

export function BrandMonogramBadge({
  label,
  size = 36,
  rounded = 'square',
  className = '',
}: BrandMonogramBadgeProps) {
  const monogram = getBrandMonogram(label);
  const fontSize = Math.max(10, Math.round(size * 0.34));

  return (
    <span
      className={`brand-monogram-badge ${rounded === 'circle' ? 'is-circle' : ''} ${className}`.trim()}
      aria-hidden="true"
      title={label}
      style={{
        width: size,
        height: size,
        minWidth: size,
        fontSize,
        backgroundColor: monogram.bg,
        color: monogram.fg,
      }}
    >
      {monogram.initials}
    </span>
  );
}
