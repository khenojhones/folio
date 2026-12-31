import { useEffect, useMemo, useRef } from 'react';
import { renderQrSvg } from '../../core/qr-svg';
import { useFolio } from '../../state/folio-store';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

function safeQrSvg(payload: string, sizePx: number): string {
  const svg = renderQrSvg(payload, sizePx);
  return svg.startsWith('<svg') ? svg : '';
}

export function BatchLabelsPrintModal() {
  const { activeModal, setActiveModal, items, printBatchItemIds } = useFolio();

  const isOpen = activeModal?.type === 'batch_labels_print';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setActiveModal]);

  const { mounted, exiting } = useAnimatedPresence(isOpen, 150);
  const lastItemsRef = useRef<typeof items>([]);

  const selectedItems = useMemo(() => {
    if (!isOpen) return lastItemsRef.current;
    const targetIds = printBatchItemIds.length > 0 ? printBatchItemIds : activeModal.itemIds;
    const byId = new Map(items.map((item) => [item.id, item]));
    const next = targetIds.map((id) => byId.get(id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    lastItemsRef.current = next;
    return next;
  }, [isOpen, activeModal, printBatchItemIds, items]);

  if (!mounted) {
    return null;
  }

  return (
    <div
      data-overlay="middle-modal"
      data-exiting={exiting ? 'true' : 'false'}
      className={[
        'fixed inset-0 z-[var(--z-modal)] bg-[var(--backdrop)] backdrop-blur-[4px] flex items-center justify-center p-4',
        exiting ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in',
      ].join(' ')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !exiting) {
          setActiveModal(null);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Print QR Labels (A4)"
        className={[
          'w-[520px] max-w-[92vw] max-h-[86vh] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] flex flex-col overflow-hidden',
          exiting ? 'animate-modal-out' : 'animate-modal-in',
        ].join(' ')}
      >
        {/* Header */}
        <div className="no-print min-h-[48px] px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)]">
              Print QR Labels (A4)
            </h2>
            <p className="text-[11.5px] text-[var(--ink-secondary)]">
              {selectedItems.length} label{selectedItems.length === 1 ? '' : 's'} with dashed cut borders
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            aria-label="Close batch print preview"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {selectedItems.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--ink-tertiary)]">
              No items selected for printing.
            </div>
          ) : (
            <div className="print-a4-grid grid grid-cols-3 gap-2.5 bg-white p-2 rounded-[8px] border border-[var(--border-subtle)]">
              {selectedItems.map((item) => {
                const code = item.code || item.id.slice(0, 8);
                const qrSvg = safeQrSvg(code, 88);
                return (
                  <div
                    key={item.id}
                    className="print-label-card border border-dashed border-[#000000] bg-white text-[#000000] p-2.5 flex flex-col items-center justify-center text-center min-w-0"
                  >
                    {qrSvg && (
                      <div
                        className="flex items-center justify-center"
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                      />
                    )}
                    <div className="print-code font-mono text-[12px] font-bold tabular-nums mt-1.5 text-[#000000]">
                      {code}
                    </div>
                    <div className="print-title text-[10px] leading-[13px] max-w-full truncate mt-0.5 text-[#000000]">
                      {item.title}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="no-print min-h-[52px] px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)]">
            {selectedItems.length} item{selectedItems.length === 1 ? '' : 's'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-secondary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={() => window.print()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-40 active:scale-[0.97]"
            >
              Print
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
