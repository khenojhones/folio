import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TrackerStatus } from '../../core/types';
import { StatusIcon } from './StatusIcon';
import { useAnimatedPresence } from './useAnimatedPresence';

const MENU_MIN_WIDTH = 206;
const MENU_MAX_WIDTH = 260;
const MENU_GAP = 5;
const VIEWPORT_PAD = 8;

interface MenuPosition {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  flipUp: boolean;
}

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
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const { mounted: menuMounted, exiting: menuExiting } = useAnimatedPresence(open, 120);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const interactive = Boolean(statuses && statuses.length > 0 && onSelect);

  const computePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estHeight = Math.min(260, (statuses?.length ?? 1) * 32 + 12);
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - MENU_GAP - VIEWPORT_PAD);
    const spaceAbove = Math.max(0, rect.top - MENU_GAP - VIEWPORT_PAD);
    const flipUp = spaceBelow < estHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.min(260, Math.max(120, flipUp ? spaceAbove : spaceBelow));

    const horizPos =
      align === 'right'
        ? {
            right: Math.max(
              VIEWPORT_PAD,
              Math.min(
                Math.max(VIEWPORT_PAD, window.innerWidth - MENU_MIN_WIDTH - VIEWPORT_PAD),
                window.innerWidth - rect.right
              )
            ),
          }
        : {
            left: Math.max(
              VIEWPORT_PAD,
              Math.min(
                Math.max(VIEWPORT_PAD, window.innerWidth - MENU_MAX_WIDTH - VIEWPORT_PAD),
                rect.left
              )
            ),
          };

    if (flipUp) {
      setMenuPos({
        ...horizPos,
        bottom: window.innerHeight - rect.top + MENU_GAP,
        maxHeight,
        flipUp: true,
      });
    } else {
      setMenuPos({
        ...horizPos,
        top: rect.bottom + MENU_GAP,
        maxHeight,
        flipUp: false,
      });
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open, align, statuses?.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);

    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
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
        ref={triggerRef}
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

      {menuMounted &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            data-overlay="popover"
            aria-label="Select status"
            style={{
              position: 'fixed',
              maxHeight: `${menuPos.maxHeight}px`,
              ...(menuPos.right !== undefined
                ? { right: `${menuPos.right}px` }
                : { left: `${menuPos.left ?? VIEWPORT_PAD}px` }),
              ...(menuPos.flipUp
                ? { bottom: `${menuPos.bottom}px`, transformOrigin: 'bottom center' }
                : { top: `${menuPos.top}px`, transformOrigin: 'top center' }),
            }}
            onClick={(e) => e.stopPropagation()}
            className={[
              'z-[var(--z-popover)] min-w-[206px] max-w-[260px] overflow-y-auto rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] p-1',
              menuExiting ? 'animate-popover-out pointer-events-none' : 'animate-popover-in',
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
          </div>,
          document.body
        )}
    </div>
  );
}
