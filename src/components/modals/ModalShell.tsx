import { useEffect, useId, type ReactNode } from 'react';

export interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  width?: number | string;
  children: ReactNode;
}

export function ModalShell({
  title,
  subtitle,
  onClose,
  footer,
  width = 500,
  children,
}: ModalShellProps) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const resolvedWidth = typeof width === 'number' ? `${width}px` : width;

  return (
    <div
      data-overlay="middle-modal"
      className="no-print animate-backdrop-in fixed inset-0 z-[var(--z-modal)] bg-[var(--backdrop)] backdrop-blur-[4px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ width: resolvedWidth }}
        className="animate-modal-in max-w-[92vw] max-h-[86vh] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="min-h-[48px] shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex flex-col gap-0.5">
            <h2
              id={titleId}
              className="text-[14px] leading-[20px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)] truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11.5px] leading-[16px] text-[var(--ink-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-[28px] h-[28px] shrink-0 rounded-[7px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms] active:scale-[0.96]"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3.5">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer !== undefined && footer !== null && (
          <div className="min-h-[52px] shrink-0 px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
