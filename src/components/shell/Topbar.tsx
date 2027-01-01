import { useMemo } from 'react';
import { getTrackerItemLabels } from '../../core/presets';
import { useFolio, type WorkspacePage } from '../../state/folio-store';
import { SettingsIcon } from '../shared/SettingsIcon';

function PageIcon({ page }: { page: WorkspacePage }) {
  switch (page) {
    case 'briefing':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
          <circle cx="8" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M8 1.8V3M8 13V14.2M1.8 8H3M13 8H14.2M3.6 3.6L4.5 4.5M11.5 11.5L12.4 12.4M12.4 3.6L11.5 4.5M4.5 11.5L3.6 12.4"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'board':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
          <rect x="2" y="2.5" width="3.4" height="11" rx="0.8" stroke="currentColor" strokeWidth="1.35" />
          <rect x="6.3" y="2.5" width="3.4" height="7.5" rx="0.8" stroke="currentColor" strokeWidth="1.35" />
          <rect x="10.6" y="2.5" width="3.4" height="9.5" rx="0.8" stroke="currentColor" strokeWidth="1.35" />
        </svg>
      );
    case 'deadlines':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M8 4.8V8.2L10.4 9.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'print_queue':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
          <path d="M4.5 5.5V2.5H11.5V5.5" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
          <rect x="2.5" y="5.5" width="11" height="6" rx="1" stroke="currentColor" strokeWidth="1.35" />
          <path d="M4.5 9.5H11.5V13.5H4.5V9.5Z" fill="var(--bg-surface)" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
        </svg>
      );
    case 'completed':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5.4 8.2L7.2 10L10.7 6.3" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
          <path d="M3 4H13M3 8H13M3 12H9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
  }
}

export function Topbar() {
  const {
    activePage,
    activeTracker,
    setActiveModal,
    setSidebarOpen,
  } = useFolio();

  const { singular, plural } = getTrackerItemLabels(activeTracker);

  const title = useMemo(() => {
    switch (activePage) {
      case 'briefing':
        return "Today's Briefing";
      case 'all':
        return `All ${plural}`;
      case 'board':
        return 'Board';
      case 'deadlines':
        return 'Deadlines';
      case 'print_queue':
        return 'Codes & Print';
      case 'completed':
        return 'Completed';
      default:
        return "Today's Briefing";
    }
  }, [activePage, plural]);

  return (
    <header className="no-print h-[48px] shrink-0 px-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3">
      {/* Left: Mobile Drawer Button + Page Icon + Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open navigation"
          className="min-[861px]:hidden w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 4H13.5M2.5 8H13.5M2.5 12H13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>

        <PageIcon page={activePage} />
        <h1 className="text-[15px] leading-[20px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)] truncate">
          {title}
        </h1>
      </div>

      {/* Right: Secondary Controls + Far-Right Primary New Item Trigger */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Export Excel */}
        {activeTracker && (
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'excel_export', trackerId: activeTracker.id })}
            title="Export to Excel (.xlsx)"
            aria-label="Export Excel (.xlsx)"
            className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms] active:scale-[0.97]"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
              <path d="M8 2.5V9.5M8 9.5L5.2 6.7M8 9.5L10.8 6.7" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2.5 11V12.5C2.5 13.05 2.95 13.5 3.5 13.5H12.5C13.05 13.5 13.5 13.05 13.5 12.5V11" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
            </svg>
            <span className="max-[640px]:hidden">Export Excel</span>
          </button>
        )}

        {/* Workspace Settings */}
        {activeTracker && (
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'tracker_settings', trackerId: activeTracker.id })}
            title="Workspace settings"
            aria-label="Workspace settings"
            className="h-[28px] w-[28px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms] active:scale-[0.97]"
          >
            <SettingsIcon size={14} />
          </button>
        )}

        {/* Primary Far-Right New Item Trigger */}
        {activeTracker && (
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'new_item', defaultTrackerId: activeTracker.id })}
            className="h-[28px] ml-0.5 px-2.5 rounded-[6px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center gap-1.5 text-[12px] font-medium shadow-[var(--shadow-xs)] transition-colors duration-[110ms] active:scale-[0.98]"
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span>New {singular}</span>
            <kbd className="max-[640px]:hidden font-mono text-[9.5px] leading-[12px] px-1 py-[1px] rounded-[3px] bg-white/20 text-white/95">
              N
            </kbd>
          </button>
        )}
      </div>
    </header>
  );
}
