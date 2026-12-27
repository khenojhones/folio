import { useEffect, useMemo, useRef, useState } from 'react';
import { INKS } from '../../core/presets';
import { useFolio } from '../../state/folio-store';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatWorkClockLabel(workDays: number[], workStart: string, workEnd: string): string {
  const sorted = [...new Set(workDays)].sort((a, b) => a - b);
  let dayLabel = 'Custom';
  if (sorted.length === 5 && sorted[0] === 1 && sorted[4] === 5) {
    dayLabel = 'Mon–Fri';
  } else if (sorted.length === 6 && sorted[0] === 1 && sorted[5] === 6) {
    dayLabel = 'Mon–Sat';
  } else if (sorted.length === 7) {
    dayLabel = 'Every day';
  } else if (sorted.length > 0 && sorted.length <= 3) {
    dayLabel = sorted.map((d) => DAY_NAMES[d - 1] ?? '').filter(Boolean).join(', ');
  }
  const startH = workStart.slice(0, 2);
  const endH = workEnd.slice(0, 2);
  return `${dayLabel} · ${startH}–${endH}`;
}

export function Topbar() {
  const {
    activeRoute,
    activeTracker,
    trackers,
    settings,
    viewMode,
    setViewMode,
    updateSettings,
    setActiveOperator,
    setActiveModal,
    setSidebarOpen,
  } = useFolio();

  const [operatorMenuOpen, setOperatorMenuOpen] = useState(false);
  const [newOperatorName, setNewOperatorName] = useState('');
  const operatorPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!operatorMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        operatorPopoverRef.current &&
        !operatorPopoverRef.current.contains(e.target as Node)
      ) {
        setOperatorMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [operatorMenuOpen]);

  const showSlaPill = useMemo(() => {
    if (activeTracker) return activeTracker.traits.sla;
    return trackers.some((t) => t.traits.sla);
  }, [activeTracker, trackers]);

  const showViewSwitcher = Boolean(activeTracker && activeTracker.traits.pipeline);
  const showOperatorSwitcher = settings.show_operator_switcher;

  const title = activeTracker ? activeTracker.name : "Today's Briefing";
  const inkDef = INKS.find((i) => i.key === activeTracker?.ink) ?? INKS[0];
  const pipColor = activeTracker
    ? settings.theme === 'dark'
      ? inkDef.darkHex
      : inkDef.lightHex
    : 'var(--accent)';

  const clockLabel = formatWorkClockLabel(
    settings.calendar_config.work_days,
    settings.calendar_config.work_start,
    settings.calendar_config.work_end
  );

  const handleToggleTheme = () => {
    void updateSettings('theme', settings.theme === 'dark' ? 'light' : 'dark');
  };

  const handleToggleDensity = () => {
    void updateSettings('density', settings.density === 'airy' ? 'compact' : 'airy');
  };

  const handleAddOperator = async () => {
    const trimmed = newOperatorName.trim();
    if (!trimmed) return;
    await setActiveOperator(trimmed);
    setNewOperatorName('');
    setOperatorMenuOpen(false);
  };

  return (
    <header className="no-print h-[46px] shrink-0 px-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3">
      {/* Left: Mobile Drawer Button + Ink Pip + Title */}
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

        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 transition-colors duration-[240ms]"
          style={{ backgroundColor: pipColor }}
          aria-hidden="true"
        />
        <h1 className="text-[15px] leading-[20px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)] truncate">
          {title}
        </h1>
      </div>

      {/* Right: Trait-Adaptive Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {showSlaPill && (
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'working_calendar' })}
            title="Working calendar & holidays"
            className="h-[28px] px-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] flex items-center gap-1.5 text-[11px] font-mono font-medium tabular-nums text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.97]"
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
              <path d="M8 5V8.2L10.3 9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <span className="max-[640px]:hidden">{clockLabel}</span>
          </button>
        )}

        {showOperatorSwitcher && (
          <div className="relative" ref={operatorPopoverRef}>
            <button
              type="button"
              onClick={() => setOperatorMenuOpen((v) => !v)}
              className="h-[28px] px-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.97]"
            >
              <span className="max-[720px]:hidden text-[var(--ink-tertiary)]">Operator:</span>
              <span className="text-[var(--ink-primary)] max-w-[110px] truncate">
                {settings.active_operator || 'Unset'}
              </span>
              <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {operatorMenuOpen && (
              <div
                data-overlay="popover"
                className="absolute right-0 top-[calc(100%+6px)] z-[var(--z-popover)] min-w-[216px] rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] p-1.5"
              >
                <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Active Operator
                </div>
                <div className="flex flex-col gap-0.5 max-h-[180px] overflow-y-auto">
                  {settings.operator_list.map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => {
                        void setActiveOperator(op);
                        setOperatorMenuOpen(false);
                      }}
                      className={[
                        'w-full px-2 py-1.5 rounded-[6px] text-left text-[12.5px] flex items-center justify-between transition-colors duration-[110ms]',
                        settings.active_operator === op
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]',
                      ].join(' ')}
                    >
                      <span className="truncate">{op}</span>
                      {settings.active_operator === op && (
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M3.5 8.5L6.5 11.5L12.5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  ))}
                  {settings.operator_list.length === 0 && (
                    <div className="px-2 py-1.5 text-[12px] text-[var(--ink-tertiary)]">
                      No operators saved yet.
                    </div>
                  )}
                </div>
                <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex gap-1">
                  <input
                    type="text"
                    value={newOperatorName}
                    onChange={(e) => setNewOperatorName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddOperator();
                      }
                    }}
                    placeholder="Add name..."
                    className="flex-1 min-w-0 h-[28px] px-2 rounded-[6px] text-[12px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddOperator()}
                    className="h-[28px] px-2 rounded-[6px] text-[11.5px] font-medium bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors duration-[110ms]"
                  >
                    Set
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOperatorMenuOpen(false);
                    setActiveModal({ type: 'app_settings', tab: 'shared_desk' });
                  }}
                  className="mt-1 w-full px-2 py-1 rounded-[5px] text-left text-[11.5px] text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)]"
                >
                  Manage operators...
                </button>
              </div>
            )}
          </div>
        )}

        {showViewSwitcher && (
          <div
            role="group"
            aria-label="View mode"
            className="relative h-[28px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-[2px] bottom-[2px] left-[2px] w-[calc(50%-2px)] rounded-[5px] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)] transition-transform duration-[220ms] ease-[var(--ease-out-expo)]"
              style={{
                transform: viewMode === 'kanban' ? 'translateX(100%)' : 'translateX(0)',
              }}
            />
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={[
                'relative z-[1] h-full px-2.5 text-[11.5px] font-medium rounded-[5px] transition-colors duration-[110ms]',
                viewMode === 'table' ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-tertiary)] hover:text-[var(--ink-secondary)]',
              ].join(' ')}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={[
                'relative z-[1] h-full px-2.5 text-[11.5px] font-medium rounded-[5px] transition-colors duration-[110ms]',
                viewMode === 'kanban' ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-tertiary)] hover:text-[var(--ink-secondary)]',
              ].join(' ')}
            >
              Kanban
            </button>
          </div>
        )}

        {/* Density Toggle */}
        <button
          type="button"
          onClick={handleToggleDensity}
          title={settings.density === 'airy' ? 'Switch to compact density' : 'Switch to airy density'}
          aria-label="Toggle row density"
          className="h-[28px] w-[28px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.97]"
        >
          {settings.density === 'airy' ? (
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 3.5H13.5M2.5 8H13.5M2.5 12.5H13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 3H13.5M2.5 6.3H13.5M2.5 9.7H13.5M2.5 13H13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          )}
        </button>

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={handleToggleTheme}
          title={settings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle color theme"
          className="h-[28px] w-[28px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.97]"
        >
          {settings.theme === 'dark' ? (
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="M8 2V3.2M8 12.8V14M2 8H3.2M12.8 8H14M3.8 3.8L4.6 4.6M11.4 11.4L12.2 12.2M12.2 3.8L11.4 4.6M4.6 11.4L3.8 12.2"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M12.8 10.2A5.2 5.2 0 0 1 5.8 3.2A5.5 5.5 0 1 0 12.8 10.2Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>

        {/* HTML Report */}
        <button
          type="button"
          onClick={() =>
            setActiveModal({
              type: 'html_report',
              trackerId: activeRoute === 'briefing' ? undefined : activeRoute,
            })
          }
          title="Export read-only HTML report"
          aria-label="Export HTML report"
          className="h-[28px] px-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.97]"
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 2H9.5L12.5 5V14H4V2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M6.5 9.5H10M6.5 11.5H9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <span className="max-[720px]:hidden">Report</span>
        </button>

        {/* Tracker Settings (only when viewing a tracker) */}
        {activeTracker && (
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'tracker_settings', trackerId: activeTracker.id })}
            title="Tracker settings"
            aria-label="Tracker settings"
            className="h-[28px] w-[28px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--ink-secondary)] transition-colors duration-[110ms] active:scale-[0.97]"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="2.1" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="M8 2V3.3M8 12.7V14M2 8H3.3M12.7 8H14M3.76 3.76L4.68 4.68M11.32 11.32L12.24 12.24M12.24 3.76L11.32 4.68M4.68 11.32L3.76 12.24"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>
    </header>
  );
}
