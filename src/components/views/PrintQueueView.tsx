import { useMemo, useState } from 'react';
import { nowIsoInTz } from '../../core/datetime';
import { evaluateItemSla } from '../../core/sla-engine';
import { useFolio } from '../../state/folio-store';
import { Checkbox } from '../shared/Checkbox';
import { SlaPill } from '../shared/SlaPill';
import { StatusPill } from '../shared/StatusPill';

export function PrintQueueView() {
  const {
    activeTracker,
    items,
    settings,
    checkedIds,
    toggleCheckedId,
    setCheckedIds,
    setSelectedItemId,
    setActiveModal,
    setPrintBatchItemIds,
  } = useFolio();

  const [filterText, setFilterText] = useState('');

  const nowIso = useMemo(
    () => nowIsoInTz(settings.calendar_config.iana_timezone),
    [settings.calendar_config.iana_timezone, items, activeTracker]
  );

  const rows = useMemo(() => {
    if (!activeTracker) return [];
    const q = filterText.trim().toLowerCase();
    return items
      .filter(
        (item) =>
          item.tracker_id === activeTracker.id &&
          item.deleted_at === null &&
          item.is_archived === 0
      )
      .filter((item) => {
        if (!q) return true;
        return `${item.code} ${item.title} ${item.searchable_values_text}`.toLowerCase().includes(q);
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [activeTracker, items, filterText]);

  if (!activeTracker || !activeTracker.traits.physical) {
    return null;
  }

  const allChecked = rows.length > 0 && rows.every((r) => checkedIds.has(r.id));
  const someChecked = !allChecked && rows.some((r) => checkedIds.has(r.id));
  const selectedIds = Array.from(checkedIds);

  const handleToggleAll = () => {
    if (allChecked) setCheckedIds([]);
    else setCheckedIds(rows.map((r) => r.id));
  };

  const handlePrintSelected = () => {
    const ids = selectedIds.length > 0 ? selectedIds : rows.map((r) => r.id);
    if (ids.length === 0) return;
    setPrintBatchItemIds(ids);
    setActiveModal({ type: 'batch_labels_print', itemIds: ids });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)]">
      {/* Toolbar */}
      <div className="min-h-[42px] px-3.5 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2.5 flex-wrap shrink-0">
        <input
          type="text"
          data-folio-search="true"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter by code or title..."
          aria-label="Filter printable records"
          className="h-[28px] w-[220px] max-w-full px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handlePrintSelected}
            className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)] disabled:opacity-45 transition-colors duration-[110ms]"
          >
            {selectedIds.length > 0
              ? `Print ${selectedIds.length} QR Labels (A4)`
              : 'Print All QR Labels (A4)'}
          </button>
        </div>
      </div>

      {/* Table Header */}
      <div className="sticky top-0 z-[var(--z-sticky)] h-[31px] bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center px-2 text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)] select-none shrink-0">
        <div className="w-[34px] shrink-0 flex items-center justify-center">
          <Checkbox
            checked={allChecked}
            indeterminate={someChecked}
            onChange={handleToggleAll}
            ariaLabel="Select all printable items"
          />
        </div>
        <div className="w-[96px] shrink-0 px-2">Control Code</div>
        <div className="flex-1 min-w-[160px] px-2">Title</div>
        {activeTracker.traits.pipeline && <div className="w-[152px] shrink-0 px-2 max-[820px]:hidden">Stage</div>}
        {activeTracker.traits.sla && <div className="w-[126px] shrink-0 px-2 max-[720px]:hidden">SLA</div>}
        <div className="w-[104px] shrink-0 px-2 text-right">Stub</div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border-subtle)]">
        {rows.length === 0 ? (
          <div className="py-16 px-6 text-center text-[13px] text-[var(--ink-tertiary)]">
            No coded records yet.
          </div>
        ) : (
          rows.map((item) => {
            const isChecked = checkedIds.has(item.id);
            const status = activeTracker.statuses.find((s) => s.id === item.status_id);
            const sla = activeTracker.traits.sla
              ? evaluateItemSla(item, activeTracker.sla_rules, settings.calendar_config, nowIso)
              : null;

            return (
              <div
                key={item.id}
                onClick={() => setSelectedItemId(item.id)}
                className={[
                  'px-2 h-[42px] flex items-center cursor-pointer transition-colors duration-[110ms]',
                  isChecked ? 'bg-[var(--accent-soft)]' : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]',
                ].join(' ')}
              >
                <div className="w-[34px] shrink-0 flex items-center justify-center">
                  <Checkbox
                    checked={isChecked}
                    onChange={() => toggleCheckedId(item.id)}
                    ariaLabel={`Select ${item.code || item.title}`}
                  />
                </div>
                <div className="w-[96px] shrink-0 px-2 font-mono text-[12px] font-semibold tabular-nums text-[var(--ink-primary)] truncate">
                  {item.code || '—'}
                </div>
                <div className="flex-1 min-w-[160px] px-2 text-[13px] font-medium text-[var(--ink-primary)] truncate">
                  {item.title}
                </div>
                {activeTracker.traits.pipeline && (
                  <div className="w-[152px] shrink-0 px-2 max-[820px]:hidden">
                    {status && <StatusPill status={status} />}
                  </div>
                )}
                {activeTracker.traits.sla && (
                  <div className="w-[126px] shrink-0 px-2 max-[720px]:hidden">
                    {sla && sla.state !== 'none' && <SlaPill snapshot={sla} />}
                  </div>
                )}
                <div
                  className="w-[104px] shrink-0 px-2 flex justify-end"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setActiveModal({ type: 'claim_stub_print', itemId: item.id })}
                    className="h-[26px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--ink-primary)]"
                  >
                    Claim Stub
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
