import { useMemo } from 'react';
import { INKS } from '../../core/presets';
import type { TraitKey } from '../../core/types';
import { useFolio } from '../../state/folio-store';

const TRAIT_LABELS: Record<TraitKey, string> = {
  pipeline: 'Pipeline',
  sla: 'SLA',
  physical: 'QR / Codes',
  hierarchy: 'Sub-items',
  metrics: 'Points',
};

const ROW_HEIGHT = 34;

export function Sidebar() {
  const {
    trackers,
    items,
    activeRoute,
    activeTracker,
    settings,
    isSidebarOpen,
    setSidebarOpen,
    switchRoute,
    setActiveModal,
  } = useFolio();

  const itemCountByTracker = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      if (item.deleted_at !== null || item.is_archived === 1) continue;
      counts[item.tracker_id] = (counts[item.tracker_id] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const activeTrackerIndex = useMemo(() => {
    if (activeRoute === 'briefing') return -1;
    return trackers.findIndex((t) => t.id === activeRoute);
  }, [activeRoute, trackers]);

  const inkHex = (inkKey: string) => {
    const def = INKS.find((i) => i.key === inkKey) ?? INKS[0];
    return settings.theme === 'dark' ? def.darkHex : def.lightHex;
  };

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
          'no-print w-[236px] shrink-0 h-full bg-[var(--bg-canvas)] flex flex-col select-none',
          'px-2.5 pt-3 pb-2.5 gap-2',
          'max-[860px]:fixed max-[860px]:inset-y-0 max-[860px]:left-0 max-[860px]:z-[var(--z-inspector)]',
          'max-[860px]:shadow-[var(--shadow-lg)] max-[860px]:transition-transform max-[860px]:duration-[220ms]',
          'max-[860px]:ease-[var(--ease-out-expo)]',
          isSidebarOpen ? 'max-[860px]:translate-x-0' : 'max-[860px]:-translate-x-full',
        ].join(' ')}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between px-1.5 h-8">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-[6px] bg-[var(--ink-primary)] text-[var(--ink-inverse)] flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3 2.5C3 2.22386 3.22386 2 3.5 2H9.5L13 5.5V13.5C13 13.7761 12.7761 14 12.5 14H3.5C3.22386 14 3 13.7761 3 13.5V2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path d="M9.5 2V5.5H13" stroke="currentColor" strokeWidth="1.4" />
                <path d="M5.5 8.5H10.5M5.5 11H8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </span>
            <span className="text-[14.5px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)] truncate">
              Folio
            </span>
          </div>
          <button
            type="button"
            className="min-[861px]:hidden w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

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

        {/* Primary Home: Today's Briefing */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => switchRoute('briefing')}
            className={[
              'relative w-full h-[34px] px-2.5 rounded-[7px] flex items-center justify-between text-[13px] transition-colors duration-[110ms]',
              activeRoute === 'briefing'
                ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] font-medium shadow-[var(--shadow-xs)] border border-[var(--border-subtle)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]',
            ].join(' ')}
          >
            {activeRoute === 'briefing' && (
              <span
                className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--accent)]"
                aria-hidden="true"
              />
            )}
            <span className="flex items-center gap-2 min-w-0 truncate">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
                <circle cx="8" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M8 1.8V3M8 13V14.2M1.8 8H3M13 8H14.2M3.6 3.6L4.5 4.5M11.5 11.5L12.4 12.4M12.4 3.6L11.5 4.5M4.5 11.5L3.6 12.4"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </svg>
              <span className="truncate">Today&apos;s Briefing</span>
            </span>
          </button>
        </div>

        {/* Trackers Section */}
        <div className="flex-1 min-h-0 flex flex-col pt-2 overflow-y-auto">
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[10.5px] leading-[16px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
              Trackers
            </span>
            <button
              type="button"
              onClick={() => setActiveModal({ type: 'new_tracker' })}
              title="New tracker"
              aria-label="New tracker"
              className="w-5 h-5 rounded-[5px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms]"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="relative flex flex-col">
            {/* 34px-step spring-gliding active rail highlight */}
            {activeTrackerIndex >= 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 h-[34px] rounded-[7px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-xs)] transition-transform duration-[230ms] ease-[var(--ease-out-expo)]"
                style={{ transform: `translateY(${activeTrackerIndex * ROW_HEIGHT}px)` }}
              >
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--accent)]" />
              </div>
            )}

            {trackers.map((tracker) => {
              const isActive = activeRoute === tracker.id;
              const count = itemCountByTracker[tracker.id] ?? 0;
              return (
                <button
                  key={tracker.id}
                  type="button"
                  onClick={() => switchRoute(tracker.id)}
                  className={[
                    'relative z-[1] w-full h-[34px] px-2.5 rounded-[7px] flex items-center justify-between text-[13px] transition-colors duration-[110ms]',
                    isActive
                      ? 'text-[var(--ink-primary)] font-medium'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]',
                  ].join(' ')}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0 transition-colors duration-[240ms]"
                      style={{ backgroundColor: inkHex(tracker.ink) }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{tracker.name}</span>
                  </span>
                  <span className="font-mono text-[11px] leading-[16px] font-medium tabular-nums text-[var(--ink-tertiary)] shrink-0 ml-2">
                    {count}
                  </span>
                </button>
              );
            })}

            {trackers.length === 0 && (
              <div className="px-2 py-3 text-[12px] text-[var(--ink-tertiary)]">
                No trackers yet. Click + to create one.
              </div>
            )}
          </div>
        </div>

        {/* Active Traits Readout (tracker route only) */}
        {activeTracker && enabledTraits.length > 0 && (
          <div className="px-1.5 pt-2 border-t border-[var(--border-default)]">
            <div className="text-[10px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)] mb-1.5 px-0.5">
              Active Traits
            </div>
            <div className="flex flex-wrap gap-1">
              {enabledTraits.map((trait) => (
                <span
                  key={trait}
                  className="text-[10.5px] font-medium px-1.5 py-[2px] rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--ink-secondary)]"
                >
                  {TRAIT_LABELS[trait]}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Footer Controls */}
        <div className="flex flex-col gap-1 pt-2 border-t border-[var(--border-default)]">
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'app_settings' })}
            className="w-full h-[32px] px-2 rounded-[7px] flex items-center gap-2 text-[12.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms]"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
              <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="M8 2V3.3M8 12.7V14M2 8H3.3M12.7 8H14M3.76 3.76L4.68 4.68M11.32 11.32L12.24 12.24M12.24 3.76L11.32 4.68M4.68 11.32L3.76 12.24"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal({ type: 'app_settings', tab: 'vault' })}
            className="w-full h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] transition-colors duration-[110ms]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--sla-ok-fg)] shrink-0" aria-hidden="true" />
            <span className="truncate">Saved on this device</span>
          </button>
        </div>
      </aside>
    </>
  );
}
