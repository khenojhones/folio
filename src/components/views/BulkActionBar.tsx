import { useRef } from 'react';
import { useFolio } from '../../state/folio-store';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

export function BulkActionBar() {
  const {
    activeTracker,
    items,
    checkedIds,
    bulkSetStatus,
    softDeleteItems,
    clearSelection,
    setActiveModal,
    setPrintBatchItemIds,
  } = useFolio();

  const hasSelection = checkedIds.size > 0;
  const { mounted, exiting } = useAnimatedPresence(hasSelection, 160);
  const lastCountRef = useRef(0);
  if (hasSelection) lastCountRef.current = checkedIds.size;

  if (!mounted) {
    return null;
  }

  const displayCount = hasSelection ? checkedIds.size : lastCountRef.current;

  const selectedIds = Array.from(checkedIds);
  const canAdvanceStage = Boolean(activeTracker?.traits.pipeline && activeTracker.statuses.length > 1);
  const canPrintQr = Boolean(activeTracker?.traits.physical);

  const handleAdvanceStage = async () => {
    if (!activeTracker || !activeTracker.traits.pipeline) return;
    const statuses = activeTracker.statuses;
    if (statuses.length < 2) return;

    const groups = new Map<string, string[]>();
    for (const id of selectedIds) {
      const item = items.find((i) => i.id === id);
      if (!item) continue;
      const idx = statuses.findIndex((s) => s.id === item.status_id);
      const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, statuses.length - 1);
      const targetId = statuses[nextIdx].id;
      if (targetId === item.status_id) continue;
      const list = groups.get(targetId) ?? [];
      list.push(id);
      groups.set(targetId, list);
    }

    for (const [targetStatusId, ids] of groups) {
      await bulkSetStatus(ids, targetStatusId);
    }
  };

  const handlePrintLabels = () => {
    setPrintBatchItemIds(selectedIds);
    setActiveModal({ type: 'batch_labels_print', itemIds: selectedIds });
  };

  return (
    <div
      data-overlay="bulk-bar"
      data-exiting={exiting ? 'true' : 'false'}
      role="toolbar"
      aria-label="Bulk actions"
      className={[
        'no-print fixed bottom-[22px] left-1/2 -translate-x-1/2 z-[var(--z-bulk)] h-[40px] px-2.5 rounded-[10px] bg-[var(--ink-primary)] text-[var(--ink-inverse)] shadow-[var(--shadow-lg)] flex items-center gap-2 whitespace-nowrap',
        exiting ? 'animate-toast-out pointer-events-none' : 'animate-toast-in',
      ].join(' ')}
    >
      <span className="font-mono text-[11.5px] font-medium tabular-nums px-1.5">
        {displayCount} selected
      </span>

      <span className="w-[1px] h-[18px] bg-current opacity-20" aria-hidden="true" />

      {canAdvanceStage && (
        <button
          type="button"
          onClick={() => void handleAdvanceStage()}
          className="h-[28px] px-2.5 rounded-[6px] text-[12px] font-medium hover:bg-[color-mix(in_srgb,var(--ink-inverse)_16%,transparent)] active:scale-[0.97] transition-all duration-[110ms] cursor-pointer"
        >
          Advance Stage
        </button>
      )}

      {canPrintQr && (
        <button
          type="button"
          onClick={handlePrintLabels}
          className="h-[28px] px-2.5 rounded-[6px] text-[12px] font-medium hover:bg-[color-mix(in_srgb,var(--ink-inverse)_16%,transparent)] active:scale-[0.97] transition-all duration-[110ms] cursor-pointer"
        >
          Print QR Labels (A4)
        </button>
      )}

      <button
        type="button"
        onClick={() => void softDeleteItems(selectedIds)}
        className="h-[28px] px-2.5 rounded-[6px] text-[12px] font-medium hover:bg-[color-mix(in_srgb,var(--ink-inverse)_16%,transparent)] active:scale-[0.97] transition-all duration-[110ms] cursor-pointer"
      >
        Archive / Delete
      </button>

      <button
        type="button"
        onClick={clearSelection}
        className="h-[28px] px-2 rounded-[6px] text-[12px] font-medium opacity-75 hover:opacity-100 hover:bg-[color-mix(in_srgb,var(--ink-inverse)_16%,transparent)] active:scale-[0.97] transition-all duration-[110ms] cursor-pointer"
      >
        Clear
      </button>
    </div>
  );
}
