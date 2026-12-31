import { useEffect, useRef, useState } from 'react';
import { formatDisplayTimestamp } from '../../core/datetime';
import { renderQrSvg } from '../../core/qr-svg';
import { useFolio } from '../../state/folio-store';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

type PaperMode = '58mm' | '80mm' | 'letter';

const PAPER_MODES: Array<{ value: PaperMode; label: string }> = [
  { value: '58mm', label: '58mm' },
  { value: '80mm', label: '80mm' },
  { value: 'letter', label: 'Letter' },
];

function safeQrSvg(payload: string, sizePx: number): string {
  const svg = renderQrSvg(payload, sizePx);
  return svg.startsWith('<svg') ? svg : '';
}

export function ClaimStubPrintModal() {
  const { activeModal, setActiveModal, items, trackers, settings } = useFolio();
  const [paper, setPaper] = useState<PaperMode>('58mm');

  const isOpen = activeModal?.type === 'claim_stub_print';
  const itemId = isOpen ? activeModal.itemId : null;
  const { mounted, exiting } = useAnimatedPresence(isOpen, 150);
  const lastItemRef = useRef<(typeof items)[number] | null>(null);

  const liveItem = itemId ? items.find((i) => i.id === itemId) ?? null : null;
  if (liveItem) lastItemRef.current = liveItem;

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

  const item = liveItem ?? lastItemRef.current;
  if (!mounted || !item) {
    return null;
  }

  const tracker = trackers.find((t) => t.id === item.tracker_id);
  const tz = settings.calendar_config.iana_timezone;
  const code = item.code || item.id.slice(0, 8);
  const qrSize = paper === '58mm' ? 120 : paper === '80mm' ? 148 : 164;
  const qrSvg = safeQrSvg(code, qrSize);
  const receivedText = formatDisplayTimestamp(item.created_at, tz);
  const dueText = item.sla_due_at ? formatDisplayTimestamp(item.sla_due_at, tz) : null;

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
        aria-label="Print Claim Stub"
        className={[
          'w-[480px] max-w-[92vw] max-h-[86vh] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] flex flex-col overflow-hidden',
          exiting ? 'animate-modal-out' : 'animate-modal-in',
        ].join(' ')}
      >
        {/* Header */}
        <div className="no-print min-h-[48px] px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)]">
              Print Claim Stub
            </h2>
            <p className="text-[11.5px] text-[var(--ink-secondary)]">
              High-contrast monochrome slip for thermal rolls or standard paper
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            aria-label="Close print preview"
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
        <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center gap-4">
          {/* Paper mode selector */}
          <div className="no-print inline-flex p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)]">
            {PAPER_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={paper === m.value}
                onClick={() => setPaper(m.value)}
                className={[
                  'h-[26px] px-3 rounded-[5px] text-[11.5px] font-medium transition-colors duration-[110ms]',
                  paper === m.value
                    ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--ink-tertiary)] hover:text-[var(--ink-secondary)]',
                ].join(' ')}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Printable Monochrome Preview */}
          <div
            data-paper={paper}
            className={[
              'print-claim-stub bg-white text-[#000000] border border-dashed border-[#000000] p-4 flex flex-col items-center gap-2 text-center',
              paper === '58mm'
                ? 'w-[220px]'
                : paper === '80mm'
                  ? 'w-[302px]'
                  : 'w-full max-w-[380px]',
            ].join(' ')}
          >
            {tracker && (
              <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#000000]">
                {tracker.name}
              </div>
            )}

            <div className="print-code font-mono text-[26px] leading-[30px] font-bold tracking-[0.04em] tabular-nums text-[#000000]">
              {code}
            </div>

            {qrSvg && (
              <div
                className="my-1 flex items-center justify-center"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            )}

            <div className="text-[12.5px] font-semibold leading-[17px] text-[#000000] w-full">
              {item.title}
            </div>

            <hr className="print-divider w-full border-0 border-t border-dashed border-[#000000] my-1" />

            <div className="w-full flex flex-col gap-1 text-[11px] text-[#000000]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">Received</span>
                <span className="font-mono tabular-nums">{receivedText}</span>
              </div>
              {dueText && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">Projected Release</span>
                  <span className="font-mono tabular-nums font-semibold">{dueText}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="no-print min-h-[52px] px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-secondary)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] active:scale-[0.97]"
          >
            Print
          </button>
        </div>
      </div>
    </div>
  );
}
