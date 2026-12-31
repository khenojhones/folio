import { useEffect, useRef, useState } from 'react';
import { useFolio, type UndoEntry } from '../../state/folio-store';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

const DURATION_MS = 5000;
const TICK_MS = 50;

export function UndoToast() {
  const { undoStack, undoLastAction, dismissUndoToast } = useFolio();
  const latest = undoStack.length > 0 ? undoStack[undoStack.length - 1] : null;
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState(DURATION_MS);
  const remainingRef = useRef(DURATION_MS);
  const [paused, setPaused] = useState(false);
  const lastEntryRef = useRef<UndoEntry | null>(null);

  const visible = latest !== null && latest.id !== hiddenId;
  if (visible && latest) lastEntryRef.current = latest;

  const { mounted, exiting } = useAnimatedPresence(visible, 160);

  useEffect(() => {
    if (!latest) return;
    remainingRef.current = DURATION_MS;
    setRemainingMs(DURATION_MS);
    setPaused(false);
  }, [latest?.id]);

  useEffect(() => {
    if (!visible || !latest || paused) return;
    const id = window.setInterval(() => {
      const next = Math.max(0, remainingRef.current - TICK_MS);
      remainingRef.current = next;
      setRemainingMs(next);
      if (next <= 0) {
        window.clearInterval(id);
        setHiddenId(latest.id);
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [visible, latest?.id, paused]);

  const entry = visible && latest ? latest : lastEntryRef.current;
  if (!mounted || !entry) {
    return null;
  }

  const pct = Math.max(0, Math.min(1, remainingMs / DURATION_MS));

  return (
    <div
      key={entry.id}
      role="status"
      aria-live="polite"
      data-exiting={exiting ? 'true' : 'false'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={[
        'no-print fixed bottom-[36px] right-4 z-[var(--z-toast)] rounded-[8px] bg-[var(--ink-primary)] text-[var(--ink-inverse)] shadow-[var(--shadow-popover)] max-w-[90vw] overflow-hidden',
        exiting ? 'animate-toast-out pointer-events-none' : 'animate-toast-in',
      ].join(' ')}
    >
      <div className="h-[36px] px-2.5 flex items-center gap-2.5">
        <span className="text-[12px] font-medium truncate max-w-[240px]">{entry.label}</span>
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
      <div className="h-[2px] w-full bg-white/15 overflow-hidden">
        <div
          className="h-full origin-left bg-white/60 transition-transform duration-[50ms] linear"
          style={{ transform: `scaleX(${pct})` }}
        />
      </div>
    </div>
  );
}
