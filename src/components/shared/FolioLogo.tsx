import { useId } from 'react';
import type { ThemeMode } from '../../core/types';

export interface FolioLogoProps {
  size?: number;
  theme?: ThemeMode;
  className?: string;
}

/**
 * Folio "Minimalist Pure Facet" v2.0 brand mark.
 * 4-plane 2:1 isometric monogram (5:8 golden bounds inside 120x120 viewBox).
 */
export function FolioLogo({ size = 20, theme = 'light', className }: FolioLogoProps) {
  const uid = useId().replace(/:/g, '');
  const isDark = theme === 'dark';

  const g1 = isDark ? ['#FDF8F0', '#EAE0CE'] : ['#FAF4EA', '#E7DAC6'];
  const g2 = isDark ? ['#9DAAB8', '#6B7888'] : ['#8E9BA9', '#626F7E'];
  const g3 = isDark ? ['#EB9A6D', '#C56439'] : ['#E39162', '#BC5E34'];
  const g4 = isDark ? ['#3C4756', '#262E39'] : ['#2E3844', '#1A2129'];
  const showRidges = size >= 36;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Folio"
      className={className ? `shrink-0 ${className}` : 'shrink-0'}
    >
      <defs>
        <linearGradient id={`${uid}-p1`} x1="31" y1="12" x2="91" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={g1[0]} />
          <stop offset="100%" stopColor={g1[1]} />
        </linearGradient>
        <linearGradient id={`${uid}-p2`} x1="41" y1="42" x2="41" y2="98" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={g2[0]} />
          <stop offset="100%" stopColor={g2[1]} />
        </linearGradient>
        <linearGradient id={`${uid}-p3`} x1="83" y1="52" x2="34" y2="95" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={g3[0]} />
          <stop offset="100%" stopColor={g3[1]} />
        </linearGradient>
        <linearGradient id={`${uid}-p4`} x1="41" y1="88" x2="41" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={g4[0]} />
          <stop offset="100%" stopColor={g4[1]} />
        </linearGradient>
      </defs>
      <g>
        <polygon points="31,98 51,88 51,108" fill={`url(#${uid}-p4)`} stroke={`url(#${uid}-p4)`} strokeWidth="0.45" strokeLinejoin="round" />
        <polygon points="31,98 51,68 83,52 83,72 51,88" fill={`url(#${uid}-p3)`} stroke={`url(#${uid}-p3)`} strokeWidth="0.45" strokeLinejoin="round" />
        <polygon points="31,42 51,52 51,68 31,98" fill={`url(#${uid}-p2)`} stroke={`url(#${uid}-p2)`} strokeWidth="0.45" strokeLinejoin="round" />
        <polygon points="31,42 91,12 91,32 51,52" fill={`url(#${uid}-p1)`} stroke={`url(#${uid}-p1)`} strokeWidth="0.45" strokeLinejoin="round" />
      </g>
      {showRidges && (
        <g fill="none" strokeLinecap="round" pointerEvents="none">
          <line x1="31.8" y1="41.6" x2="90.2" y2="12.4" stroke={isDark ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.65)'} strokeWidth="0.95" />
          <line x1="31.6" y1="42.3" x2="50.5" y2="51.7" stroke={isDark ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.65)'} strokeWidth="0.7" />
          <line x1="51.6" y1="67.7" x2="82.4" y2="52.3" stroke={isDark ? 'rgba(255,232,214,0.36)' : 'rgba(255,234,218,0.42)'} strokeWidth="0.85" />
        </g>
      )}
    </svg>
  );
}
