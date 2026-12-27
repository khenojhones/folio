import type { CSSProperties } from 'react';
import type { SlaSnapshot } from '../../core/sla-engine';

export interface SlaPillProps {
  snapshot: SlaSnapshot;
  compact?: boolean;
}

export function SlaPill({ snapshot, compact = false }: SlaPillProps) {
  if (snapshot.state === 'none') {
    return null;
  }

  const isPaused = snapshot.state === 'paused';
  const isMet = snapshot.state === 'met';
  const isActive =
    snapshot.state === 'ok' || snapshot.state === 'warn' || snapshot.state === 'breach';

  let fgVar = 'var(--sla-ok-fg)';
  let bgVar = 'var(--sla-ok-bg)';
  let borderVar = 'var(--sla-ok-border)';

  if (snapshot.state === 'warn') {
    fgVar = 'var(--sla-warn-fg)';
    bgVar = 'var(--sla-warn-bg)';
    borderVar = 'var(--sla-warn-border)';
  } else if (snapshot.state === 'breach') {
    fgVar = 'var(--sla-breach-fg)';
    bgVar = 'var(--sla-breach-bg)';
    borderVar = 'var(--sla-breach-border)';
  } else if (snapshot.state === 'paused') {
    fgVar = 'var(--sla-paused-fg)';
    bgVar = 'var(--sla-paused-bg)';
    borderVar = 'var(--sla-paused-border)';
  }

  const clampedPct = Math.min(100, Math.max(0, Math.round(snapshot.pct)));

  const style: CSSProperties = {
    color: fgVar,
    backgroundColor: bgVar,
    borderColor: borderVar,
    borderStyle: isPaused ? 'dashed' : 'solid',
    ...(isPaused
      ? {
          backgroundImage:
            'repeating-linear-gradient(-45deg, transparent 0px, transparent 4px, var(--sla-paused-border) 4px, var(--sla-paused-border) 5px)',
        }
      : {}),
  };

  return (
    <span
      data-sla-state={snapshot.state}
      style={style}
      className={[
        'relative inline-flex items-center gap-1 rounded-[6px] border font-mono text-[11px] leading-[16px] font-medium tracking-[-0.01em] tabular-nums whitespace-nowrap overflow-hidden shrink-0',
        compact ? 'h-[20px] px-1.5' : 'h-[22px] px-2',
      ].join(' ')}
    >
      {isPaused && (
        <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="2.5" y="2" width="2.4" height="8" rx="0.6" fill="currentColor" />
          <rect x="7.1" y="2" width="2.4" height="8" rx="0.6" fill="currentColor" />
        </svg>
      )}
      {isMet && (
        <svg width="10" height="10" viewBox="0 0 14 14" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M2.8 7.4L5.6 10.2L11.2 4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      <span className="relative z-[1]">{snapshot.label}</span>

      {isActive && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 right-0 bottom-0 h-[2px] bg-black/[0.06] dark:bg-white/[0.08]"
        >
          <span
            data-sla-runway="true"
            style={{
              display: 'block',
              height: '2px',
              width: `${clampedPct}%`,
              backgroundColor: fgVar,
            }}
          />
        </span>
      )}
    </span>
  );
}
