import { useEffect, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { nowIsoInTz } from '../../core/datetime';
import { useFolio } from '../../state/folio-store';
import { Checkbox } from '../shared/Checkbox';
import { SlaPill } from '../shared/SlaPill';
import { StatusPill } from '../shared/StatusPill';
import { SubitemBadge } from '../shared/SubitemBadge';
import { filterTrackerItems } from './FilterStrip';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function TableView() {
  const {
    activeTracker,
    items,
    subtasksByItemId,
    settings,
    checkedIds,
    focusedIndex,
    activeModal,
    searchQuery,
    statusFilter,
    slaFilter,
    setSelectedItemId,
    setItemStatus,
    toggleCheckedId,
    setCheckedIds,
    setFocusedIndex,
  } = useFolio();

  const scrollRef = useRef<HTMLDivElement | null>(null);

  const nowIso = useMemo(
    () => nowIsoInTz(settings.calendar_config.iana_timezone),
    [settings.calendar_config.iana_timezone, items, activeTracker]
  );

  const { filtered: rows, slaByItemId } = useMemo(() => {
    if (!activeTracker) {
      return { filtered: [], slaByItemId: {} };
    }
    return filterTrackerItems(items, activeTracker, settings.calendar_config, nowIso, {
      statusFilter,
      slaFilter,
      searchQuery,
    });
  }, [activeTracker, items, settings.calendar_config, nowIso, statusFilter, slaFilter, searchQuery]);

  const rowHeightPx = settings.density === 'airy' ? 44 : 38;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeightPx,
    overscan: 8,
    initialRect: { width: 1024, height: 600 },
  });

  useEffect(() => {
    if (!activeTracker) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeModal || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) {
        return;
      }
      if (rows.length === 0) return;
      const key = e.key.toLowerCase();

      if (key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        const next = focusedIndex < 0 ? 0 : Math.min(rows.length - 1, focusedIndex + 1);
        setFocusedIndex(next);
        virtualizer.scrollToIndex(next, { align: 'auto' });
        return;
      }

      if (key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = focusedIndex <= 0 ? 0 : focusedIndex - 1;
        setFocusedIndex(next);
        virtualizer.scrollToIndex(next, { align: 'auto' });
        return;
      }

      if (e.key === 'Enter' && focusedIndex >= 0 && focusedIndex < rows.length) {
        e.preventDefault();
        setSelectedItemId(rows[focusedIndex].id);
        return;
      }

      if (key === 'x' && focusedIndex >= 0 && focusedIndex < rows.length) {
        e.preventDefault();
        toggleCheckedId(rows[focusedIndex].id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTracker, activeModal, rows, focusedIndex, setFocusedIndex, setSelectedItemId, toggleCheckedId, virtualizer]);

  if (!activeTracker) {
    return null;
  }

  const traits = activeTracker.traits;
  const primaryCustomField = activeTracker.custom_fields.find((f) => !f.archived) ?? null;

  const allChecked = rows.length > 0 && rows.every((r) => checkedIds.has(r.id));
  const someChecked = !allChecked && rows.some((r) => checkedIds.has(r.id));

  const handleToggleAll = () => {
    if (allChecked) {
      setCheckedIds([]);
    } else {
      setCheckedIds(rows.map((r) => r.id));
    }
  };

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <div
      ref={scrollRef}
      role="table"
      aria-label={activeTracker.name}
      className="flex-1 min-h-0 overflow-auto bg-[var(--bg-surface)]"
    >
      {/* Sticky 31px header */}
      <div
        role="rowgroup"
        className="sticky top-0 z-[var(--z-sticky)] h-[31px] bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center px-2 text-[10.5px] leading-[16px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)] select-none"
      >
        <div role="columnheader" className="w-[34px] shrink-0 flex items-center justify-center">
          <Checkbox
            checked={allChecked}
            indeterminate={someChecked}
            onChange={handleToggleAll}
            ariaLabel="Select all visible rows"
          />
        </div>

        {traits.physical && (
          <div role="columnheader" className="w-[88px] shrink-0 px-2">
            Code
          </div>
        )}

        <div role="columnheader" className="flex-1 min-w-[200px] px-2">
          Title
        </div>

        {primaryCustomField && (
          <div role="columnheader" className="w-[156px] shrink-0 px-2 max-[960px]:hidden truncate">
            {activeTracker.vocabulary.secondaryLabel || primaryCustomField.label}
          </div>
        )}

        {traits.pipeline && (
          <div role="columnheader" className="w-[168px] shrink-0 px-2 truncate">
            {activeTracker.vocabulary.statusLabel}
          </div>
        )}

        {traits.sla && (
          <div role="columnheader" className="w-[136px] shrink-0 px-2">
            SLA
          </div>
        )}

        {traits.metrics && (
          <div role="columnheader" className="w-[74px] shrink-0 px-2 text-right">
            Points
          </div>
        )}
      </div>

      {/* Virtualized rows */}
      {rows.length === 0 ? (
        <div className="py-16 px-6 text-center text-[13px] text-[var(--ink-tertiary)]">
          No items match the current view.
        </div>
      ) : (
        <div
          role="rowgroup"
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            position: 'relative',
            width: '100%',
          }}
        >
          {virtualRows.map((virtualRow) => {
            const item = rows[virtualRow.index];
            if (!item) return null;

            const status = activeTracker.statuses.find((s) => s.id === item.status_id);
            const sla = slaByItemId[item.id];
            const isChecked = checkedIds.has(item.id);
            const isFocused = virtualRow.index === focusedIndex;
            const isBreached = Boolean(
              traits.sla && sla?.state === 'breach' && status?.category !== 'done'
            );
            const subtasks = (subtasksByItemId[item.id] ?? []).filter(
              (s) => s.deleted_at === null
            );
            const doneCount = subtasks.filter((s) => s.done === 1).length;
            const secondaryVal = primaryCustomField
              ? item.custom_values[primaryCustomField.id]
              : null;

            return (
              <div
                key={item.id}
                role="row"
                data-index={virtualRow.index}
                data-item-id={item.id}
                data-focused={isFocused ? 'true' : 'false'}
                data-breached={isBreached ? 'true' : 'false'}
                onClick={() => {
                  setFocusedIndex(virtualRow.index);
                  setSelectedItemId(item.id);
                }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: 'var(--row-height)',
                  transform: `translateY(${virtualRow.start}px)`,
                }}
                className={[
                  'px-2 border-b border-[var(--border-subtle)] flex items-center cursor-pointer transition-colors duration-[110ms]',
                  isChecked
                    ? 'bg-[var(--accent-soft)]'
                    : isFocused
                      ? 'bg-[var(--bg-hover)] ring-1 ring-inset ring-[var(--border-strong)]'
                      : isBreached
                        ? 'bg-[color-mix(in_srgb,var(--sla-breach-bg)_38%,var(--bg-surface))] hover:bg-[color-mix(in_srgb,var(--sla-breach-bg)_55%,var(--bg-surface))]'
                        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]',
                ].join(' ')}
              >
                <div role="cell" className="w-[34px] shrink-0 flex items-center justify-center">
                  <Checkbox
                    checked={isChecked}
                    onChange={() => toggleCheckedId(item.id)}
                    ariaLabel={`Select ${item.title}`}
                  />
                </div>

                {traits.physical && (
                  <div
                    role="cell"
                    className="w-[88px] shrink-0 px-2 font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink-tertiary)] truncate"
                  >
                    {item.code || '—'}
                  </div>
                )}

                <div role="cell" className="flex-1 min-w-[200px] px-2 flex items-center gap-2 overflow-hidden">
                  <span className="text-[13px] leading-[18px] font-medium tracking-[-0.008em] text-[var(--ink-primary)] truncate">
                    {item.title}
                  </span>
                  {traits.hierarchy && subtasks.length > 0 && (
                    <SubitemBadge done={doneCount} total={subtasks.length} />
                  )}
                </div>

                {primaryCustomField && (
                  <div
                    role="cell"
                    className="w-[156px] shrink-0 px-2 text-[12px] text-[var(--ink-secondary)] truncate max-[960px]:hidden"
                  >
                    {secondaryVal !== null && secondaryVal !== undefined && String(secondaryVal).trim()
                      ? String(secondaryVal)
                      : '—'}
                  </div>
                )}

                {traits.pipeline && (
                  <div role="cell" className="w-[168px] shrink-0 px-2 flex items-center min-w-0">
                    {status ? (
                      <StatusPill
                        status={status}
                        statuses={activeTracker.statuses}
                        onSelect={(nextId) => void setItemStatus(item.id, nextId)}
                      />
                    ) : null}
                  </div>
                )}

                {traits.sla && (
                  <div role="cell" className="w-[136px] shrink-0 px-2 flex items-center">
                    {sla && sla.state !== 'none' ? <SlaPill snapshot={sla} /> : null}
                  </div>
                )}

                {traits.metrics && (
                  <div
                    role="cell"
                    className="w-[74px] shrink-0 px-2 text-right font-mono text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]"
                  >
                    {item.points !== null ? `${item.points} pts` : '—'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
