import { useEffect, useState } from 'react';
import { useFolio } from '../../state/folio-store';
import { FolioLogo } from '../shared/FolioLogo';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function WindowTitlebar() {
  const { activeTracker, setupCompleted, locked, settings } = useFolio();
  const [isMaximized, setIsMaximized] = useState(false);
  const inTauri = isTauriRuntime();

  useEffect(() => {
    if (!inTauri) return;
    let cancelled = false;
    let unlisten: (() => void) | null = null;

    void (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        const max = await win.isMaximized();
        if (!cancelled) setIsMaximized(max);
        unlisten = await win.onResized(async () => {
          try {
            const next = await win.isMaximized();
            if (!cancelled) setIsMaximized(next);
          } catch {
            // Ignore resize query errors during teardown.
          }
        });
        if (cancelled) {
          unlisten();
        }
      } catch {
        // Ignore outside Tauri runtime.
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [inTauri]);

  const handleMinimize = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    } catch {
      // Ignore outside desktop shell.
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // Ignore outside desktop shell.
    }
  };

  const handleClose = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch {
      // Ignore outside desktop shell.
    }
  };

  return (
    <div
      data-testid="window-titlebar"
      className="no-print h-[36px] shrink-0 bg-[var(--bg-canvas)] flex items-center select-none relative z-[70]"
    >
      {/* Left Brand + Workspace Context (draggable) */}
      <div
        data-tauri-drag-region
        onDoubleClick={() => {
          if (inTauri) void handleToggleMaximize();
        }}
        className="flex items-center gap-2 pl-3 pr-2 h-full min-w-0 shrink-0"
      >
        <FolioLogo size={18} theme={settings.theme} className="pointer-events-none" />
        <span className="text-[12.5px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)] pointer-events-none">
          Folio
        </span>
        {setupCompleted && !locked && activeTracker && (
          <>
            <span className="text-[var(--ink-tertiary)] text-[11px] pointer-events-none">/</span>
            <span className="text-[12px] font-medium text-[var(--ink-secondary)] truncate max-w-[220px] pointer-events-none">
              {activeTracker.name}
            </span>
          </>
        )}
      </div>

      {/* Center Drag Strip */}
      <div
        data-tauri-drag-region
        onDoubleClick={() => {
          if (inTauri) void handleToggleMaximize();
        }}
        className="flex-1 h-full min-w-[40px]"
      />

      {/* Flush Windows Controls (Tauri desktop only) */}
      {inTauri && (
        <div className="flex items-center h-full shrink-0">
          <button
            type="button"
            aria-label="Minimize window"
            onClick={() => void handleMinimize()}
            className="w-[42px] h-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[90ms]"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6H10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            onClick={() => void handleToggleMaximize()}
            className="w-[42px] h-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[90ms]"
          >
            {isMaximized ? (
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <rect x="2" y="4" width="6.5" height="6.5" rx="0.8" stroke="currentColor" strokeWidth="1.15" />
                <path d="M4 4V2.5C4 2.22 4.22 2 4.5 2H9.5C9.78 2 10 2.22 10 2.5V7.5C10 7.78 9.78 8 9.5 8H8.5" stroke="currentColor" strokeWidth="1.15" />
              </svg>
            ) : (
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <rect x="2" y="2" width="8" height="8" rx="0.9" stroke="currentColor" strokeWidth="1.15" />
              </svg>
            )}
          </button>
          <button
            type="button"
            aria-label="Close window"
            onClick={() => void handleClose()}
            className="w-[42px] h-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[#c42b1c] hover:text-white transition-colors duration-[90ms]"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
