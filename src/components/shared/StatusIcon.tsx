import type { StatusCategory } from '../../core/types';

export interface StatusIconProps {
  category: StatusCategory;
  color: string;
  size?: number;
  className?: string;
}

export function StatusIcon({ category, color, size = 12, className }: StatusIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className ? `shrink-0 ${className}` : 'shrink-0'}
      style={{ color }}
    >
      {category === 'backlog' && (
        <circle
          cx="8"
          cy="8"
          r="5.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="2.4 2"
        />
      )}
      {category === 'active' && (
        <>
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 4.4A3.6 3.6 0 0 1 8 11.6Z" fill="currentColor" />
        </>
      )}
      {category === 'paused' && (
        <>
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="6" y="5.5" width="1.5" height="5" rx="0.5" fill="currentColor" />
          <rect x="8.5" y="5.5" width="1.5" height="5" rx="0.5" fill="currentColor" />
        </>
      )}
      {category === 'done' && (
        <>
          <circle cx="8" cy="8" r="6" fill="currentColor" opacity="0.16" />
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M5.5 8.2L7.2 9.9L10.7 6.3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
