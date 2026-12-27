import { useEffect, useRef } from 'react';
import { FirstRunSetupModal } from './components/shell/FirstRunSetupModal';
import { LocalLockScreen } from './components/shell/LocalLockScreen';
import { QuickCaptureBar } from './components/shell/QuickCaptureBar';
import { Sidebar } from './components/shell/Sidebar';
import { StampTicketHud } from './components/shell/StampTicketHud';
import { StatusFooter } from './components/shell/StatusFooter';
import { Topbar } from './components/shell/Topbar';
import { UndoToast } from './components/shell/UndoToast';
import { useFolio } from './state/folio-store';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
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
  } = useFolio();

  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const currentInk = activeTracker?.ink ?? 'prussian';

  // Keep root data attributes synchronized with active theme, fountain ink, and density.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-ink', currentInk);
    root.setAttribute('data-density', settings.density);
  }, [settings.theme, currentInk, settings.density]);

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
        const searchEl = document.querySelector<HTMLInputElement>('[data-folio-search="true"]');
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

          {/* Wave 4 Slot: FilterStrip */}
          <div data-slot="filter-strip" />

          {/* Wave 4 Slot: Primary View (BriefingView / TableView / KanbanView) */}
          <div
            data-slot={
              activeRoute === 'briefing'
                ? 'briefing-view'
                : viewMode === 'kanban' && activeTracker?.traits.pipeline
                  ? 'kanban-view'
                  : 'table-view'
            }
            className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center p-6 text-[13px] text-[var(--ink-tertiary)]"
          >
            {activeRoute === 'briefing'
              ? "Today's Briefing view mounts here (Wave 3/4)."
              : `${activeTracker?.name ?? 'Tracker'} ${viewMode} view mounts here (Wave 3/4).`}
          </div>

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

      {/* Wave 4 Slots: BulkActionBar, ItemInspector, CommandPalette, Modals & Print Views */}
      <div data-slot="bulk-action-bar" />
      <div data-slot="item-inspector" />
      <div data-slot="active-modal" data-modal-type={activeModal?.type ?? ''} />
      <div data-slot="print-templates" />

      {/* Bottom Floating HUDs */}
      <StampTicketHud />
      <UndoToast />

      {/* First-Run Onboarding & Casual Screen Lock */}
      {!setupCompleted && <FirstRunSetupModal />}
      {locked && <LocalLockScreen />}
    </div>
  );
}
