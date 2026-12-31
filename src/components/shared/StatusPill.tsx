import { useEffect, useRef, useState } from 'react';
import type { TrackerStatus } from '../../core/types';
import { StatusIcon } from './StatusIcon';
import { useAnimatedPresence } from './useAnimatedPresence';

export interface StatusPillProps {
  status: TrackerStatus;
  statuses?: TrackerStatus[];
  onSelect?: (statusId: string) => void;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
}

export function StatusPill({
  status,
  statuses,
  onSelect,
  size = 'sm',
  align = 'left',
}: StatusPillProps) {
  const [open, setOpen] = useState(false);
  const { mounted: menuMounted, exiting: menuExiting } = useAnimatedPresence(open, 120);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const interactive = Boolean(statuses && statuses.length > 0 && onSelect);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const sizeClass =
    size === 'md'
      ? 'h-[26px] px-2.5 text-[12px] gap-1.5'
      : 'h-[22px] px-2 text-[11.5px] gap-1.5';

  const pillStyle = {
    backgroundColor: `color-mix(in srgb, ${status.color} 11%, transparent)`,
    borderColor: `color-mix(in srgb, ${status.color} 28%, var(--border-default))`,
  };

  if (!interactive) {
    return (
      <span
        data-status-id={status.id}
        style={pillStyle}
        className={[
          'inline-flex items-center rounded-full border font-medium text-[var(--ink-primary)] whitespace-nowrap max-w-full',
          sizeClass,
        ].join(' ')}
      >
        <StatusIcon category={status.category} color={status.color} size={12} />
        <span className="truncate">{status.label}</span>
      </span>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative inline-flex max-w-full"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        data-status-id={status.id}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        style={pillStyle}
        className={[
          'inline-flex items-center rounded-full border font-medium text-[var(--ink-primary)] whitespace-nowrap max-w-full cursor-pointer transition-all duration-[110ms] ease-[var(--ease-snappy)] hover:border-[var(--border-strong)] active:scale-[0.97]',
          sizeClass,
        ].join(' ')}
      >
        <StatusIcon category={status.category} color={status.color} size={12} />
        <span className="truncate">{status.label}</span>
        <svg
          width="10"
          height="10"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className="shrink-0 text-[var(--ink-tertiary)] ml-0.5"
        >
          <path
            d="M4 6L8 10L12 6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {menuMounted && (
        <div
          role="listbox"
          data-overlay="popover"
          aria-label="Select status"
          className={[
            'absolute top-[calc(100%+5px)] z-[var(--z-popover)] min-w-[206px] rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] p-1',
            menuExiting ? 'animate-popover-out pointer-events-none' : 'animate-popover-in',
            align === 'right' ? 'right-0' : 'left-0',
          ].join(' ')}
        >
          {statuses?.map((option) => {
            const selected = option.id === status.id;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  if (!selected) {
                    onSelect?.(option.id);
                  }
                }}
                className={[
                  'w-full px-2 py-1.5 rounded-[6px] text-left text-[12.5px] flex items-center gap-2 transition-colors duration-[110ms]',
                  selected
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]',
                ].join(' ')}
              >
                <StatusIcon category={option.category} color={option.color} size={13} />
                <span className="flex-1 truncate">{option.label}</span>
                {selected && (
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M3.5 8.5L6.5 11.5L12.5 5"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
