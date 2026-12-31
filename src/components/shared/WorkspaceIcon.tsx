export interface WorkspaceIconProps {
  iconKey: string;
  size?: number;
  className?: string;
}

export function WorkspaceIcon({ iconKey, size = 14, className }: WorkspaceIconProps) {
  const cls = className ? `shrink-0 ${className}` : 'shrink-0';
  switch (iconKey) {
    case 'stamp':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M3.5 2.5H9.5L12.5 5.5V13.5H3.5V2.5Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M9.5 2.5V5.5H12.5" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M5.75 8.5H10.25M5.75 11H8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'code':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M5.5 5L2.5 8L5.5 11M10.5 5L13.5 8L10.5 11M9 3.5L7 12.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'book':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M3 3C3 2.45 3.45 2 4 2H12.5V13.5H4C3.45 13.5 3 13.05 3 12.5V3Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M5.5 2V13.5M8 5.5H10.5M8 8H10.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'check':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M5.2 8.2L7.1 10.1L10.9 6.1"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M8 2.2L13.5 5.2L8 8.2L2.5 5.2L8 2.2Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M2.5 8.2L8 11.2L13.5 8.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M2.5 11.1L8 14L13.5 11.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}
