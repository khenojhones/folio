import { useMemo, type RefObject } from 'react';
import { evaluateItemSla, type SlaSnapshot } from '../../core/sla-engine';
import type { CalendarConfig, Item, Tracker } from '../../core/types';
import { useFolio } from '../../state/folio-store';

export interface FilterStripProps {
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

const SLA_FILTERS: Array<{ key: 'breach' | 'warn' | 'paused'; label: string; color: string }> = [
  { key: 'breach', label: 'Breached', color: 'var(--sla-breach-fg)' },
  { key: 'warn', label: 'Due soon', color: 'var(--sla-warn-fg)' },
  { key: 'paused', label: 'Paused', color: 'var(--sla-paused-fg)' },
];

export function filterTrackerItems(
  items: Item[],
  tracker: Tracker,
  calendar: CalendarConfig,
  nowIso: string,
  options: {
    statusFilter: string | null;
    slaFilter: string | null;
    searchQuery: string;
  }
): { filtered: Item[]; slaByItemId: Record<string, SlaSnapshot> } {
  const slaByItemId: Record<string, SlaSnapshot> = {};
  const q = options.searchQuery.trim().toLowerCase();
  const filtered: Item[] = [];

  for (const item of items) {
    if (item.tracker_id !== tracker.id || item.deleted_at !== null || item.is_archived === 1) {
      continue;
    }

    const slaSnapshot: SlaSnapshot = tracker.traits.sla
      ? evaluateItemSla(item, tracker.sla_rules, calendar, nowIso)
      : { state: 'none', label: '', pct: 0, remainingWorkMs: 0, dueAtIso: null };
    slaByItemId[item.id] = slaSnapshot;

    if (tracker.traits.pipeline && options.statusFilter && item.status_id !== options.statusFilter) {
      continue;
    }

    if (tracker.traits.sla && options.slaFilter && slaSnapshot.state !== options.slaFilter) {
      continue;
    }

    if (q.length > 0) {
      const hay = [
        item.title,
        item.code,
        item.last_context_note,
        item.searchable_values_text,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) {
        continue;
      }
    }

    filtered.push(item);
  }

  return { filtered, slaByItemId };
}

export function FilterStrip({ searchInputRef }: FilterStripProps) {
  const {
    activeTracker,
    items,
    searchQuery,
    statusFilter,
    slaFilter,
    setSearchQuery,
    setStatusFilter,
    setSlaFilter,
  } = useFolio();

  const metrics = useMemo(() => {
    if (!activeTracker || !activeTracker.traits.metrics) return null;
    const doneIds = new Set(
      activeTracker.statuses.filter((s) => s.category === 'done').map((s) => s.id)
    );
    let completedPoints = 0;
    let totalPoints = 0;
    for (const item of items) {
      if (item.tracker_id !== activeTracker.id || item.deleted_at !== null || item.is_archived === 1) {
        continue;
      }
      const pts = item.points ?? 0;
      totalPoints += pts;
      if (doneIds.has(item.status_id)) {
        completedPoints += pts;
      }
    }
    return { completedPoints, totalPoints };
  }, [activeTracker, items]);

  if (!activeTracker) {
    return null;
  }

  return (
    <div
      data-testid="filter-strip"
      className="no-print min-h-[38px] px-3.5 py-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2.5 overflow-x-auto shrink-0"
    >
      {/* Left: Status & SLA filter pills */}
      <div className="flex items-center gap-1 min-w-0">
        {activeTracker.traits.pipeline && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setStatusFilter(null)}
              className={[
                'h-[24px] px-2 rounded-full text-[11.5px] font-medium border whitespace-nowrap transition-colors duration-[110ms] cursor-pointer',
                statusFilter === null
                  ? 'bg-[var(--ink-primary)] border-[var(--ink-primary)] text-[var(--ink-inverse)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
              ].join(' ')}
            >
              All
            </button>
            {activeTracker.statuses.map((status) => {
              const active = statusFilter === status.id;
              return (
                <button
                  key={status.id}
                  type="button"
                  onClick={() => setStatusFilter(active ? null : status.id)}
                  className={[
                    'h-[24px] px-2 rounded-full text-[11.5px] font-medium border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors duration-[110ms] cursor-pointer',
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                  ].join(' ')}
                >
                  <span
                    className="w-[6px] h-[6px] rounded-full shrink-0"
                    style={{ backgroundColor: status.color }}
                    aria-hidden="true"
                  />
                  <span>{status.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {activeTracker.traits.pipeline && activeTracker.traits.sla && (
          <span className="h-[16px] w-[1px] bg-[var(--border-default)] mx-1 shrink-0" aria-hidden="true" />
        )}

        {activeTracker.traits.sla && (
          <div className="flex items-center gap-1">
            {SLA_FILTERS.map((entry) => {
              const active = slaFilter === entry.key;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => setSlaFilter(active ? null : entry.key)}
                  className={[
                    'h-[24px] px-2 rounded-full text-[11.5px] font-medium border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors duration-[110ms] cursor-pointer',
                    active
                      ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                  ].join(' ')}
                >
                  <span
                    className="w-[6px] h-[6px] rounded-full shrink-0"
                    style={{ backgroundColor: entry.color }}
                    aria-hidden="true"
                  />
                  <span>{entry.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Inline search + live metrics rollup */}
      <div className="flex items-center gap-2 shrink-0">
        {metrics !== null && (
          <span
            data-testid="metrics-rollup"
            className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-secondary)] px-2 py-0.5 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] whitespace-nowrap"
          >
            {metrics.completedPoints} / {metrics.totalPoints} pts
          </span>
        )}

        <div className="relative flex items-center">
          <input
            ref={searchInputRef}
            data-folio-search="true"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter..."
            aria-label="Filter items"
            className="h-[26px] w-[168px] pl-2.5 pr-6 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] transition-colors duration-[110ms]"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 text-[var(--ink-tertiary)] hover:text-[var(--ink-primary)] text-[13px] leading-none cursor-pointer"
            >
              ×
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-1.5 px-1 rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono text-[10px] leading-[13px] font-medium text-[var(--ink-tertiary)]"
            >
              /
            </kbd>
          )}
        </div>
      </div>
    </div>
  );
}
