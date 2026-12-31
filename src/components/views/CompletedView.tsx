import { useMemo, useState } from 'react';
import { formatDisplayTimestamp, nowIsoInTz } from '../../core/datetime';
import { getTrackerItemLabels } from '../../core/presets';
import { evaluateItemSla } from '../../core/sla-engine';
import { useFolio } from '../../state/folio-store';
import { SlaPill } from '../shared/SlaPill';
import { StatusPill } from '../shared/StatusPill';

export function CompletedView() {
  const { activeTracker, items, settings, setSelectedItemId, setItemStatus } = useFolio();
  const [filterText, setFilterText] = useState('');

  const nowIso = useMemo(
    () => nowIsoInTz(settings.calendar_config.iana_timezone),
    [settings.calendar_config.iana_timezone, items, activeTracker]
  );

  const rows = useMemo(() => {
    if (!activeTracker) return [];
    const doneIds = new Set(
      activeTracker.statuses.filter((s) => s.category === 'done').map((s) => s.id)
    );
    const q = filterText.trim().toLowerCase();
    return items
      .filter(
        (item) =>
          item.tracker_id === activeTracker.id &&
          item.deleted_at === null &&
          item.is_archived === 0 &&
          doneIds.has(item.status_id)
      )
      .filter((item) => {
        if (!q) return true;
        return `${item.code} ${item.title} ${item.searchable_values_text}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aMs = Date.parse(a.sla_completed_at ?? a.updated_at);
        const bMs = Date.parse(b.sla_completed_at ?? b.updated_at);
        return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
      });
  }, [activeTracker, items, filterText]);

  if (!activeTracker) return null;

  const { plural } = getTrackerItemLabels(activeTracker);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)]">
      <div className="min-h-[42px] px-3.5 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2.5 shrink-0">
        <span className="text-[12px] text-[var(--ink-secondary)]">
          <span className="font-mono tabular-nums font-semibold text-[var(--ink-primary)]">
            {rows.length}
          </span>{' '}
          completed {plural.toLowerCase()}
        </span>
        <input
          type="text"
          data-folio-search="true"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={`Filter completed ${plural.toLowerCase()}...`}
          aria-label="Filter completed items"
          className="h-[28px] w-[220px] max-w-full px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]"
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border-subtle)]">
        {rows.length === 0 ? (
          <div className="py-16 px-6 text-center text-[13px] text-[var(--ink-tertiary)]">
            No completed {plural.toLowerCase()} yet.
          </div>
        ) : (
          rows.map((item) => {
            const status = activeTracker.statuses.find((s) => s.id === item.status_id);
            const sla = activeTracker.traits.sla
              ? evaluateItemSla(item, activeTracker.sla_rules, settings.calendar_config, nowIso)
              : null;
            const completedIso = item.sla_completed_at ?? item.updated_at;

            return (
              <div
                key={item.id}
                onClick={() => setSelectedItemId(item.id)}
                className="px-3.5 py-2.5 flex items-center gap-3 cursor-pointer bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-colors duration-[110ms]"
              >
                {activeTracker.traits.physical && item.code && (
                  <span className="font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink-tertiary)] shrink-0 w-[72px]">
                    {item.code}
                  </span>
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium text-[var(--ink-secondary)] line-through decoration-[var(--border-strong)] truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[var(--ink-tertiary)] mt-0.5">
                    Finished {formatDisplayTimestamp(completedIso, settings.calendar_config.iana_timezone)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeTracker.traits.sla && sla && sla.state !== 'none' && (
                    <SlaPill snapshot={sla} />
                  )}
                  {activeTracker.traits.pipeline && status && (
                    <StatusPill
                      status={status}
                      statuses={activeTracker.statuses}
                      align="right"
                      onSelect={(nextId) => void setItemStatus(item.id, nextId)}
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
