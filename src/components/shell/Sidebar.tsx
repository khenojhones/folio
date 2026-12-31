import { useEffect, useMemo, useRef, useState } from 'react';
import { nowIsoInTz } from '../../core/datetime';
import { getTrackerItemLabels } from '../../core/presets';
import { evaluateItemSla } from '../../core/sla-engine';
import type { TraitKey } from '../../core/types';
import { useFolio, type WorkspacePage } from '../../state/folio-store';
import { SettingsIcon } from '../shared/SettingsIcon';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';
import { WorkspaceIcon } from '../shared/WorkspaceIcon';

const TRAIT_LABELS: Record<TraitKey, string> = {
  pipeline: 'Board',
  sla: 'Deadlines',
  physical: 'QR / Codes',
  hierarchy: 'Sub-items',
  metrics: 'Points',
};

interface NavEntry {
  page: WorkspacePage;
  label: string;
  count?: number;
  icon: React.ReactNode;
}

export function Sidebar() {
  const {
    trackers,
    items,
    activePage,
    activeTracker,
    settings,
    isSidebarOpen,
    setSidebarOpen,
    setActivePage,
    switchWorkspace,
    setActiveModal,
  } = useFolio();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const { mounted: switcherMounted, exiting: switcherExiting } = useAnimatedPresence(switcherOpen, 120);
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [switcherOpen]);

  const counts = useMemo(() => {
    if (!activeTracker) {
      return { open: 0, urgentSla: 0, completed: 0, briefingActive: 0 };
    }
    const doneIds = new Set(
      activeTracker.statuses.filter((s) => s.category === 'done').map((s) => s.id)
    );
    const activeIds = new Set(
      activeTracker.statuses.filter((s) => s.category === 'active').map((s) => s.id)
    );
    const nowIso = nowIsoInTz(settings.calendar_config.iana_timezone);

    let open = 0;
    let urgentSla = 0;
    let completed = 0;
    let briefingActive = 0;

    for (const item of items) {
      if (item.tracker_id !== activeTracker.id || item.deleted_at !== null || item.is_archived === 1) {
        continue;
      }
      if (doneIds.has(item.status_id)) {
        completed += 1;
        continue;
      }
      open += 1;
      let isUrgent = false;
      if (activeTracker.traits.sla) {
        const snap = evaluateItemSla(item, activeTracker.sla_rules, settings.calendar_config, nowIso);
        if (snap.state === 'breach' || snap.state === 'warn') {
          urgentSla += 1;
          isUrgent = true;
        }
      }
      if (isUrgent || activeIds.has(item.status_id)) {
        briefingActive += 1;
      }
    }

    return { open, urgentSla, completed, briefingActive };
  }, [activeTracker, items, settings.calendar_config]);

  const { plural } = getTrackerItemLabels(activeTracker);

  const navEntries = useMemo<NavEntry[]>(() => {
    const entries: NavEntry[] = [
      {
        page: 'briefing',
        label: "Today's Briefing",
        count: counts.briefingActive > 0 ? counts.briefingActive : undefined,
        icon: (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
            <circle cx="8" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.4" />
            <path
              d="M8 1.8V3M8 13V14.2M1.8 8H3M13 8H14.2M3.6 3.6L4.5 4.5M11.5 11.5L12.4 12.4M12.4 3.6L11.5 4.5M4.5 11.5L3.6 12.4"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
      {
        page: 'all',
        label: `All ${plural}`,
        count: counts.open,
        icon: (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
            <path d="M3 4H13M3 8H13M3 12H9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ),
      },
    ];

    if (activeTracker?.traits.pipeline) {
      entries.push({
        page: 'board',
        label: 'Board',
        icon: (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
            <rect x="2" y="2.5" width="3.4" height="11" rx="0.8" stroke="currentColor" strokeWidth="1.35" />
            <rect x="6.3" y="2.5" width="3.4" height="7.5" rx="0.8" stroke="currentColor" strokeWidth="1.35" />
            <rect x="10.6" y="2.5" width="3.4" height="9.5" rx="0.8" stroke="currentColor" strokeWidth="1.35" />
          </svg>
        ),
      });
    }

    if (activeTracker?.traits.sla) {
      entries.push({
        page: 'deadlines',
        label: 'Deadlines',
        count: counts.urgentSla > 0 ? counts.urgentSla : undefined,
        icon: (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
            <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 4.8V8.2L10.4 9.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ),
      });
    }

    if (activeTracker?.traits.physical) {
      entries.push({
        page: 'print_queue',
        label: 'Codes & Print',
        icon: (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
            <path d="M4.5 5.5V2.5H11.5V5.5" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
            <rect x="2.5" y="5.5" width="11" height="6" rx="1" stroke="currentColor" strokeWidth="1.35" />
            <path d="M4.5 9.5H11.5V13.5H4.5V9.5Z" fill="var(--bg-canvas)" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
          </svg>
        ),
      });
    }

    entries.push({
      page: 'completed',
      label: 'Completed',
      count: counts.completed > 0 ? counts.completed : undefined,
      icon: (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5.4 8.2L7.2 10L10.7 6.3" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    });

    return entries;
  }, [activeTracker, counts, plural]);

  const enabledTraits = useMemo(() => {
    if (!activeTracker) return [];
    return (Object.keys(TRAIT_LABELS) as TraitKey[]).filter((k) => activeTracker.traits[k]);
  }, [activeTracker]);

  return (
    <>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-[var(--z-popover)] bg-[var(--backdrop)] min-[861px]:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Workspace navigation"
        className={[
          'no-print w-[232px] shrink-0 h-full bg-[var(--bg-canvas)] flex flex-col select-none',
          'px-2.5 pt-2 pb-2.5 gap-2',
          'max-[860px]:fixed max-[860px]:inset-y-0 max-[860px]:left-0 max-[860px]:z-[var(--z-inspector)]',
          'max-[860px]:shadow-[var(--shadow-lg)] max-[860px]:transition-transform max-[860px]:duration-[220ms]',
          'max-[860px]:ease-[var(--ease-out-expo)]',
          isSidebarOpen ? 'max-[860px]:translate-x-0' : 'max-[860px]:-translate-x-full',
        ].join(' ')}
      >
        {/* Mobile Drawer Close Row */}
        <div className="min-[861px]:hidden flex items-center justify-between px-1 h-7">
          <span className="text-[12.5px] font-semibold text-[var(--ink-primary)]">Navigation</span>
          <button
            type="button"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Opt-in Workspace Switcher (rendered ONLY when user created > 1 workspace) */}
        {trackers.length > 1 && activeTracker && (
          <div className="relative" ref={switcherRef}>
            <button
              type="button"
              aria-label="Switch workspace"
              aria-expanded={switcherOpen}
              onClick={() => setSwitcherOpen((v) => !v)}
              className="w-full h-[34px] px-2.5 rounded-[7px] bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-xs)] flex items-center justify-between gap-2 text-[12.5px] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors duration-[110ms]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <WorkspaceIcon iconKey={activeTracker.icon_key} className="text-[var(--accent)]" />
                <span className="truncate">{activeTracker.name}</span>
              </span>
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--ink-tertiary)]" aria-hidden="true">
                <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {switcherMounted && (
              <div
                data-overlay="popover"
                className={[
                  'absolute left-0 right-0 top-[calc(100%+5px)] z-[var(--z-popover)] rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] p-1',
                  switcherExiting ? 'animate-popover-out pointer-events-none' : 'animate-popover-in',
                ].join(' ')}
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Workspaces
                </div>
                {trackers.map((t) => {
                  const selected = t.id === activeTracker.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        switchWorkspace(t.id);
                        setSwitcherOpen(false);
                      }}
                      className={[
                        'w-full px-2 py-1.5 rounded-[6px] text-left text-[12.5px] flex items-center justify-between gap-2 transition-colors duration-[110ms]',
                        selected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]',
                      ].join(' ')}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <WorkspaceIcon iconKey={t.icon_key} />
                        <span className="truncate">{t.name}</span>
                      </span>
                      {selected && (
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M3.5 8.5L6.5 11.5L12.5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setActiveModal({ type: 'new_tracker' });
                  }}
                  className="mt-1 w-full px-2 py-1.5 border-t border-[var(--border-subtle)] text-left text-[11.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] rounded-b-[6px]"
                >
                  + Add workspace...
                </button>
              </div>
            )}
          </div>
        )}

        {/* Ctrl+K Jump Trigger */}
        <button
          type="button"
          onClick={() => setActiveModal({ type: 'command_palette' })}
          className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-xs)] flex items-center justify-between text-[12px] text-[var(--ink-tertiary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.99]"
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.4" />
              <path d="M10.5 10.5L13.5 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <span className="truncate">Jump or search...</span>
          </span>
          <kbd className="font-mono text-[10px] leading-[13px] font-medium px-1.5 py-[1px] rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-tertiary)] shrink-0">
            Ctrl+K
          </kbd>
        </button>

        {/* Purpose-Tailored Workspace Pages */}
        <nav aria-label="Workspace pages" className="flex-1 min-h-0 flex flex-col pt-1 gap-0.5 overflow-y-auto">
          {navEntries.map((entry) => {
            const isActive = activePage === entry.page;
            return (
              <button
                key={entry.page}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActivePage(entry.page)}
                className={[
                  'w-full h-[34px] px-2.5 rounded-[7px] flex items-center justify-between text-[13px] transition-colors duration-[110ms]',
                  isActive
                    ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] font-medium shadow-[var(--shadow-xs)] border border-[var(--border-subtle)]'
                    : 'text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]',
                ].join(' ')}
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <span className={isActive ? 'text-[var(--accent)]' : 'text-[var(--ink-tertiary)]'}>
                    {entry.icon}
                  </span>
                  <span className="truncate">{entry.label}</span>
                </span>
                {entry.count !== undefined && (
                  <span className="font-mono text-[11px] leading-[16px] font-medium tabular-nums text-[var(--ink-tertiary)] shrink-0 ml-2">
                    {entry.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Traits Readout */}
        {activeTracker && enabledTraits.length > 0 && (
          <div className="rounded-[8px] bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] px-2.5 py-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                Active Tools
              </span>
              <button
                type="button"
                onClick={() => setActiveModal({ type: 'tracker_settings', trackerId: activeTracker.id })}
                className="text-[10.5px] font-medium text-[var(--ink-tertiary)] hover:text-[var(--accent)] transition-colors duration-[110ms]"
              >
                Edit
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {enabledTraits.map((trait) => (
                <span
                  key={trait}
                  className="text-[10.5px] font-medium px-1.5 py-[2px] rounded-[4px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
                >
                  {TRAIT_LABELS[trait]}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Footer Controls */}
        <div className="flex flex-col gap-0.5 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'app_settings' })}
            className="group w-full h-[32px] px-2.5 rounded-[7px] flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms]"
          >
            <SettingsIcon
              size={14}
              className="text-[var(--ink-tertiary)] group-hover:text-[var(--ink-secondary)] transition-colors duration-[110ms]"
            />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal({ type: 'app_settings', tab: 'vault' })}
            title="Local vault & backups"
            className="w-full h-[26px] px-2.5 rounded-[6px] flex items-center gap-2 text-[11px] text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)] transition-colors duration-[110ms]"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--sla-ok-fg)]" aria-hidden="true">
              <path
                d="M8 1.8L13 3.8V7.6C13 10.9 10.9 13.4 8 14.3C5.1 13.4 3 10.9 3 7.6V3.8L8 1.8Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path d="M5.7 8.1L7.2 9.6L10.4 6.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="truncate">Saved on this device</span>
          </button>
        </div>
      </aside>
    </>
  );
}
