import { useEffect, useRef } from 'react';
import { ItemInspector } from './components/inspector/ItemInspector';
import { ExcelExportModal } from './components/modals/ExcelExportModal';
import { HtmlReportModal } from './components/modals/HtmlReportModal';
import { NewItemModal } from './components/modals/NewItemModal';
import { NewTrackerModal } from './components/modals/NewTrackerModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { TrackerSettingsModal } from './components/modals/TrackerSettingsModal';
import { WorkingCalendarModal } from './components/modals/WorkingCalendarModal';
import { CommandPalette } from './components/palette/CommandPalette';
import { BatchLabelsPrintModal } from './components/print/BatchLabelsPrintModal';
import { ClaimStubPrintModal } from './components/print/ClaimStubPrintModal';
import { FirstRunSetupModal } from './components/shell/FirstRunSetupModal';
import { LaunchSplash } from './components/shell/LaunchSplash';
import { LocalLockScreen } from './components/shell/LocalLockScreen';
import { Sidebar } from './components/shell/Sidebar';
import { StampTicketHud } from './components/shell/StampTicketHud';
import { StatusFooter } from './components/shell/StatusFooter';
import { Topbar } from './components/shell/Topbar';
import { UndoToast } from './components/shell/UndoToast';
import { WindowTitlebar } from './components/shell/WindowTitlebar';
import { BriefingView } from './components/views/BriefingView';
import { BulkActionBar } from './components/views/BulkActionBar';
import { CompletedView } from './components/views/CompletedView';
import { DeadlinesView } from './components/views/DeadlinesView';
import { FilterStrip } from './components/views/FilterStrip';
import { KanbanView } from './components/views/KanbanView';
import { PrintQueueView } from './components/views/PrintQueueView';
import { TableView } from './components/views/TableView';
import { useFolio } from './state/folio-store';
import type { FontSizeMode } from './core/types';

const FONT_ZOOM: Record<FontSizeMode, number> = {
  sm: 0.92,
  md: 1,
  lg: 1.08,
  xl: 1.16,
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function App() {
  const {
    ready,
    setupCompleted,
    locked,
    settings,
    activePage,
    activeTracker,
    selectedItemId,
    checkedIds,
    activeModal,
    undoLastAction,
    setActiveModal,
    setSelectedItemId,
    clearSelection,
    refreshFromDisk,
    lockApp,
  } = useFolio();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const currentInk = activeTracker?.ink ?? 'prussian';

  // Keep root data attributes synchronized with active theme, fountain ink, density, and font size.
  useEffect(() => {
    const root = document.documentElement;
    const inTauri = isTauriRuntime();
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-ink', currentInk);
    root.setAttribute('data-density', settings.density);
    root.setAttribute('data-font-size', settings.font_size);
    root.setAttribute('data-runtime', inTauri ? 'tauri' : 'web');

    if (inTauri) {
      void import('@tauri-apps/api/webview')
        .then(({ getCurrentWebview }) => getCurrentWebview().setZoom(FONT_ZOOM[settings.font_size]))
        .catch(() => {
          // Ignore if zoom API is unavailable in test/dev shell.
        });
    }
  }, [settings.theme, currentInk, settings.density, settings.font_size]);

  // Listen to Tauri IPC events from the secondary Quick-Capture window and hotkey lock gate.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    const unlisteners: Array<() => void> = [];

    void (async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event');
        const unlistenItems = await listen('folio://items-changed', () => {
          void refreshFromDisk();
        });
        if (cancelled) {
          unlistenItems();
          return;
        }
        unlisteners.push(unlistenItems);

        const unlistenUnlock = await listen('folio://prompt-unlock', () => {
          lockApp();
          window.setTimeout(() => {
            document
              .querySelector<HTMLInputElement>('[data-overlay="lock-screen"] input[type="password"]')
              ?.focus();
          }, 0);
        });
        if (cancelled) {
          unlistenUnlock();
          return;
        }
        unlisteners.push(unlistenUnlock);
      } catch {
        // Ignore outside desktop shell.
      }
    })();

    return () => {
      cancelled = true;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [refreshFromDisk, lockApp]);

  // Global keyboard shortcuts (Ctrl+K, Ctrl+Z, N, /, Esc).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (locked || !setupCompleted) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'k') {
        e.preventDefault();
        setActiveModal(activeModal?.type === 'command_palette' ? null : { type: 'command_palette' });
        return;
      }

      if (mod && key === 'z' && !e.shiftKey && !isEditableTarget(e.target)) {
        e.preventDefault();
        void undoLastAction();
        return;
      }

      if (e.key === 'Escape') {
        if (activeModal) {
          e.preventDefault();
          setActiveModal(null);
          return;
        }
        if (selectedItemId) {
          e.preventDefault();
          setSelectedItemId(null);
          return;
        }
        if (checkedIds.size > 0) {
          e.preventDefault();
          clearSelection();
        }
        return;
      }

      if (activeModal || mod || e.altKey || isEditableTarget(e.target)) {
        return;
      }

      if (key === 'n') {
        e.preventDefault();
        if (activeTracker) {
          setActiveModal({ type: 'new_item', defaultTrackerId: activeTracker.id });
        }
        return;
      }

      if (e.key === '/') {
        const searchEl =
          searchInputRef.current ??
          document.querySelector<HTMLInputElement>('[data-folio-search="true"]');
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    locked,
    setupCompleted,
    activeModal,
    activeTracker,
    selectedItemId,
    checkedIds.size,
    setActiveModal,
    setSelectedItemId,
    clearSelection,
    undoLastAction,
  ]);

  const showBulkBar = activePage === 'all' || activePage === 'print_queue';

  return (
    <div
      data-theme={settings.theme}
      data-ink={currentInk}
      data-density={settings.density}
      className="h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex flex-col font-sans antialiased"
    >
      <WindowTitlebar />

      {ready ? (
        <>
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <Sidebar />

            {/* Inset Ledger Workspace Frame */}
            <div className="flex-1 min-w-0 h-full p-[6px] pt-0 pl-0 max-[860px]:p-0 flex flex-col">
              <main className="flex-1 min-h-0 rounded-[10px] max-[860px]:rounded-none border border-[var(--border-default)] max-[860px]:border-0 bg-[var(--bg-surface)] shadow-[var(--shadow-frame)] flex flex-col overflow-hidden">
                <Topbar />

                <div
                  key={`${activeTracker?.id ?? ''}-${activePage}`}
                  className="flex-1 min-h-0 flex flex-col animate-view-in"
                >
                  {activePage === 'briefing' && <BriefingView />}
                  {activePage === 'all' && (
                    <>
                      <FilterStrip searchInputRef={searchInputRef} />
                      <TableView />
                    </>
                  )}
                  {activePage === 'board' && activeTracker?.traits.pipeline && (
                    <>
                      <FilterStrip searchInputRef={searchInputRef} />
                      <KanbanView />
                    </>
                  )}
                  {activePage === 'deadlines' && activeTracker?.traits.sla && <DeadlinesView />}
                  {activePage === 'print_queue' && activeTracker?.traits.physical && <PrintQueueView />}
                  {activePage === 'completed' && <CompletedView />}
                </div>

                <StatusFooter />
              </main>
            </div>
          </div>

          {/* Narrow-viewport New Item FAB */}
          {activeTracker && (
            <button
              type="button"
              onClick={() => setActiveModal({ type: 'new_item', defaultTrackerId: activeTracker.id })}
              aria-label="New item"
              className="no-print hidden max-[860px]:flex fixed bottom-10 right-4 z-[var(--z-sticky)] w-12 h-12 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-popover)] items-center justify-center active:scale-[0.96] transition-transform duration-[110ms]"
            >
              <svg width="20" height="20" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}

          {/* Overlays, Inspector, Modals & Print Views */}
          {showBulkBar && <BulkActionBar />}
          <ItemInspector />
          <CommandPalette />
          <NewItemModal />
          <NewTrackerModal />
          <TrackerSettingsModal />
          <SettingsModal />
          <WorkingCalendarModal />
          <HtmlReportModal />
          <ExcelExportModal />
          <ClaimStubPrintModal />
          <BatchLabelsPrintModal />

          {/* Bottom Floating HUDs */}
          <StampTicketHud />
          <UndoToast />

          {/* First-Run Onboarding & Casual Screen Lock (below 36px WindowTitlebar) */}
          <FirstRunSetupModal open={!setupCompleted} />
          <LocalLockScreen open={locked} />
        </>
      ) : (
        <div className="flex-1 min-h-0" aria-busy="true" />
      )}

      {/* Launch Splash overlays during initial vault load and unmounts after completion */}
      <LaunchSplash ready={ready} theme={settings.theme} />
    </div>
  );
}
