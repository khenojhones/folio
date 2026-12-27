import { useFolio } from '../../state/folio-store';

export function UndoToast() {
  const { undoStack, undoLastAction, dismissUndoToast } = useFolio();
  if (undoStack.length === 0) {
    return null;
  }
  const latest = undoStack[undoStack.length - 1];

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-[36px] right-4 z-[var(--z-toast)] h-[36px] px-2.5 rounded-[8px] bg-[var(--ink-primary)] text-[var(--ink-inverse)] shadow-[var(--shadow-popover)] flex items-center gap-2.5 max-w-[90vw]"
    >
      <span className="text-[12px] font-medium truncate max-w-[240px]">{latest.label}</span>
      <button
        type="button"
        onClick={() => void undoLastAction()}
        className="h-[24px] px-2 rounded-[5px] bg-white/15 hover:bg-white/25 text-[11.5px] font-medium flex items-center gap-1.5 transition-colors duration-[110ms] shrink-0"
      >
        <span>Undo</span>
        <kbd className="font-mono text-[9.5px] opacity-80">Ctrl+Z</kbd>
      </button>
      <button
        type="button"
        onClick={dismissUndoToast}
        aria-label="Dismiss undo notice"
        className="w-5 h-5 rounded-[4px] flex items-center justify-center opacity-70 hover:opacity-100 transition-opacity duration-[110ms] shrink-0"
      >
        <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
