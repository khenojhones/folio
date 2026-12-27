import { useEffect, useRef } from 'react';
import { ItemInspector } from './components/inspector/ItemInspector';
import { HtmlReportModal } from './components/modals/HtmlReportModal';
import { NewTrackerModal } from './components/modals/NewTrackerModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { TrackerSettingsModal } from './components/modals/TrackerSettingsModal';
import { WorkingCalendarModal } from './components/modals/WorkingCalendarModal';
import { CommandPalette } from './components/palette/CommandPalette';
import { BatchLabelsPrintModal } from './components/print/BatchLabelsPrintModal';
import { ClaimStubPrintModal } from './components/print/ClaimStubPrintModal';
import { FirstRunSetupModal } from './components/shell/FirstRunSetupModal';
import { LocalLockScreen } from './components/shell/LocalLockScreen';
import { QuickCaptureBar } from './components/shell/QuickCaptureBar';
import { Sidebar } from './components/shell/Sidebar';
import { StampTicketHud } from './components/shell/StampTicketHud';
import { StatusFooter } from './components/shell/StatusFooter';
import { Topbar } from './components/shell/Topbar';
import { UndoToast } from './components/shell/UndoToast';
import { BriefingView } from './components/views/BriefingView';
import { BulkActionBar } from './components/views/BulkActionBar';
import { FilterStrip } from './components/views/FilterStrip';
import { KanbanView } from './components/views/KanbanView';
import { TableView } from './components/views/TableView';
import { useFolio } from './state/folio-store';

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
    activeRoute,
    activeTracker,
    viewMode,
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

  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const currentInk = activeTracker?.ink ?? 'prussian';

  // Keep root data attributes synchronized with active theme, fountain ink, and density.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-ink', currentInk);
    root.setAttribute('data-density', settings.density);
  }, [settings.theme, currentInk, settings.density]);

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
        captureInputRef.current?.focus();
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
    selectedItemId,
    checkedIds.size,
    setActiveModal,
    setSelectedItemId,
    clearSelection,
    undoLastAction,
  ]);

  if (!ready) {
    return (
      <div className="h-screen w-screen bg-[var(--bg-canvas)] text-[var(--ink-tertiary)] flex items-center justify-center text-[13px]">
        Opening Folio...
      </div>
    );
  }

  const isBriefing = activeRoute === 'briefing' || !activeTracker;
  const showKanban = !isBriefing && viewMode === 'kanban' && activeTracker.traits.pipeline;

  return (
    <div
      data-theme={settings.theme}
      data-ink={currentInk}
      data-density={settings.density}
      className="h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex font-sans antialiased"
    >
      <Sidebar />

      {/* Inset Ledger Workspace Frame */}
      <div className="flex-1 min-w-0 h-full p-[6px] pl-0 max-[860px]:p-0 flex flex-col">
        <main className="flex-1 min-h-0 rounded-[10px] max-[860px]:rounded-none border border-[var(--border-default)] max-[860px]:border-0 bg-[var(--bg-surface)] shadow-[var(--shadow-frame)] flex flex-col overflow-hidden">
          <Topbar />
          <QuickCaptureBar inputRef={captureInputRef} />

          {!isBriefing && <FilterStrip searchInputRef={searchInputRef} />}

          {isBriefing ? <BriefingView /> : showKanban ? <KanbanView /> : <TableView />}

          <StatusFooter />
        </main>
      </div>

      {/* Narrow-viewport Quick Capture FAB */}
      <button
        type="button"
        onClick={() => captureInputRef.current?.focus()}
        aria-label="Quick capture"
        className="no-print hidden max-[860px]:flex fixed bottom-10 right-4 z-[var(--z-sticky)] w-12 h-12 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-popover)] items-center justify-center active:scale-[0.96] transition-transform duration-[110ms]"
      >
        <svg width="20" height="20" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      {/* Overlays, Inspector, Modals & Print Views */}
      {!isBriefing && <BulkActionBar />}
      <ItemInspector />
      <CommandPalette />
      <NewTrackerModal />
      <TrackerSettingsModal />
      <SettingsModal />
      <WorkingCalendarModal />
      <HtmlReportModal />
      <ClaimStubPrintModal />
      <BatchLabelsPrintModal />

      {/* Bottom Floating HUDs */}
      <StampTicketHud />
      <UndoToast />

      {/* First-Run Onboarding & Casual Screen Lock */}
      {!setupCompleted && <FirstRunSetupModal />}
      {locked && <LocalLockScreen />}
    </div>
  );
}
