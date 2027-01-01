import { save } from '@tauri-apps/plugin-dialog';
import { useEffect, useMemo, useState } from 'react';
import { nowIsoInTz } from '../../core/datetime';
import {
  buildWorkbookSpec,
  filterItemsForExcel,
  getDefaultExcelColumns,
  resolveExcelColumns,
  todayYmdInTz,
} from '../../core/excel-export';
import type {
  ExcelColumnConfig,
  ExcelColumnKind,
  ExcelDateRangeMode,
  ExcelStatusScope,
  ItemEvent,
  Subtask,
} from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { Checkbox } from '../shared/Checkbox';
import { ModalShell } from './ModalShell';
import { formatErr, slugify } from './modal-utils';

const KIND_STYLES: Record<ExcelColumnKind, { label: string; className: string }> = {
  builtin: {
    label: 'Field',
    className: 'bg-[var(--bg-subtle)] text-[var(--ink-tertiary)]',
  },
  custom_field: {
    label: 'Custom',
    className: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  },
  blank: {
    label: 'Blank',
    className: 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-dashed border-[var(--border-strong)]',
  },
  static: {
    label: 'Fixed',
    className: 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]',
  },
};

function excelColLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function makeColId(prefix: 'blank' | 'static'): string {
  return `${prefix}:${Math.random().toString(36).slice(2, 9)}`;
}

function SelectChevron() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ink-tertiary)]"
    >
      <path
        d="M4 6L8 10L12 6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ExcelExportModal() {
  const {
    activeModal,
    setActiveModal,
    trackers,
    activeTracker,
    items,
    settings,
    client,
    updateSettings,
  } = useFolio();

  const isOpen = activeModal?.type === 'excel_export';
  const requestedTrackerId =
    activeModal?.type === 'excel_export' ? activeModal.trackerId : undefined;

  const [selectedTrackerId, setSelectedTrackerId] = useState('');
  const [columns, setColumns] = useState<ExcelColumnConfig[]>([]);
  const [statusScope, setStatusScope] = useState<ExcelStatusScope>('all');
  const [dateRange, setDateRange] = useState<ExcelDateRangeMode>('all_time');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [includeAudit, setIncludeAudit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const tz = settings.calendar_config.iana_timezone;

  const hydrateForTracker = (trackerId: string) => {
    const target = trackers.find((t) => t.id === trackerId) ?? null;
    if (!target) {
      setColumns([]);
      return;
    }
    const saved = settings.excel_export_configs[target.id];
    setColumns(resolveExcelColumns(target, saved));
    setStatusScope(saved?.statusScope ?? 'all');
    setIncludeAudit(Boolean(saved?.includeAudit));
  };

  useEffect(() => {
    if (!isOpen) return;
    const fallback = requestedTrackerId ?? activeTracker?.id ?? trackers[0]?.id ?? '';
    setSelectedTrackerId(fallback);
    hydrateForTracker(fallback);
    setDateRange('all_time');
    const today = todayYmdInTz(tz);
    setCustomStart(`${today.slice(0, 7)}-01`);
    setCustomEnd(today);
    setBusy(false);
    setFeedback(null);
    setDragIndex(null);
    setDragOverIndex(null);
  }, [isOpen, requestedTrackerId, activeTracker?.id]);

  const tracker = useMemo(
    () => trackers.find((t) => t.id === selectedTrackerId) ?? null,
    [trackers, selectedTrackerId]
  );

  const defaultLabelById = useMemo(
    () =>
      new Map(
        (tracker ? getDefaultExcelColumns(tracker) : []).map((col) => [col.id, col.label])
      ),
    [tracker]
  );

  const nowIso = useMemo(() => nowIsoInTz(tz), [isOpen, tz]);

  const filteredItems = useMemo(() => {
    if (!tracker) return [];
    return filterItemsForExcel({
      tracker,
      items,
      statusScope,
      dateRange,
      customStart,
      customEnd,
      timezone: tz,
      nowIso,
    });
  }, [tracker, items, statusScope, dateRange, customStart, customEnd, tz, nowIso]);

  const enabledColumns = useMemo(() => columns.filter((c) => c.enabled), [columns]);
  const enabledCount = enabledColumns.length;
  const allEnabled = columns.length > 0 && enabledCount === columns.length;
  const noneEnabled = enabledCount === 0;

  const colLettersById = useMemo(() => {
    const map = new Map<string, string>();
    let n = 0;
    for (const col of columns) {
      if (col.enabled) {
        map.set(col.id, excelColLetter(n));
        n += 1;
      }
    }
    return map;
  }, [columns]);

  const handleClose = () => setActiveModal(null);

  const handleTrackerChange = (nextId: string) => {
    setSelectedTrackerId(nextId);
    hydrateForTracker(nextId);
    setFeedback(null);
  };

  const handleToggleColumn = (id: string) => {
    setColumns((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const handleSetAllEnabled = (enabled: boolean) => {
    setColumns((prev) => prev.map((c) => ({ ...c, enabled })));
  };

  const handleRenameColumn = (id: string, label: string) => {
    setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, label } : c)));
  };

  const handleStaticValueChange = (id: string, staticValue: string) => {
    setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, staticValue } : c)));
  };

  const reorderColumns = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    setColumns((prev) => {
      if (fromIndex >= prev.length || toIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const handleMoveColumn = (index: number, delta: -1 | 1) => {
    reorderColumns(index, index + delta);
  };

  const handleAddBlank = () => {
    setColumns((prev) => [
      ...prev,
      { id: makeColId('blank'), kind: 'blank', label: 'Remarks', enabled: true },
    ]);
  };

  const handleAddStatic = () => {
    setColumns((prev) => [
      ...prev,
      {
        id: makeColId('static'),
        kind: 'static',
        label: 'Office / Unit',
        staticValue: '',
        enabled: true,
      },
    ]);
  };

  const handleRemoveColumn = (id: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== id));
  };

  const handleResetDefaults = () => {
    if (!tracker) return;
    setColumns(getDefaultExcelColumns(tracker));
    setFeedback(null);
  };

  const handleExport = async () => {
    if (!tracker || filteredItems.length === 0 || enabledCount === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const today = todayYmdInTz(tz);
      const destPath = await save({
        defaultPath: `${slugify(tracker.name, 'folio-export')}-${today}.xlsx`,
        title: 'Export Excel Workbook (.xlsx)',
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      });
      if (!destPath) return;

      const exportNowIso = nowIsoInTz(tz);
      const nextConfigs = {
        ...settings.excel_export_configs,
        [tracker.id]: {
          columns,
          statusScope,
          includeAudit,
        },
      };
      await updateSettings('excel_export_configs', nextConfigs);

      const needSubtasks =
        tracker.traits.hierarchy &&
        columns.some((c) => c.enabled && c.id === 'builtin:subtasks_progress');

      const freshSubtasks: Record<string, Subtask[]> = {};
      if (needSubtasks) {
        const rows = await client.listSubtasksForTracker(tracker.id);
        for (const sub of rows) {
          (freshSubtasks[sub.item_id] ??= []).push(sub);
        }
      }

      const freshEvents: Record<string, ItemEvent[]> = {};
      if (includeAudit) {
        const rows = await client.listEventsForTracker(tracker.id);
        for (const evt of rows) {
          (freshEvents[evt.item_id] ??= []).push(evt);
        }
      }

      const workbook = buildWorkbookSpec({
        tracker,
        items: filteredItems,
        columns,
        calendar: settings.calendar_config,
        nowIso: exportNowIso,
        includeAudit,
        subtasksByItemId: freshSubtasks,
        eventsByItemId: freshEvents,
      });

      await client.exportXlsxFile(destPath, workbook);
      setFeedback({ kind: 'ok', text: `Saved Excel workbook to ${destPath}.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Failed to export Excel workbook.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const subtitle = tracker
    ? `${tracker.name} — column layout saves automatically for next time.`
    : 'Customize columns per workspace. Layouts save automatically.';

  const showWorkspaceSelect = trackers.length > 1;

  return (
    <ModalShell
      open={isOpen}
      title="Export Excel (.xlsx)"
      subtitle={subtitle}
      onClose={handleClose}
      width={720}
      height={580}
      bodyClassName="flex-1 min-h-0 overflow-hidden flex flex-col"
      footer={
        <>
          <span
            className={[
              'font-mono text-[11px] tabular-nums',
              filteredItems.length === 0
                ? 'text-[var(--sla-breach-fg)] font-medium'
                : 'text-[var(--ink-tertiary)]',
            ].join(' ')}
          >
            {filteredItems.length} {filteredItems.length === 1 ? 'record' : 'records'} ·{' '}
            {enabledCount} {enabledCount === 1 ? 'column' : 'columns'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)] transition-colors duration-[110ms]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !tracker || filteredItems.length === 0 || enabledCount === 0}
              onClick={() => void handleExport()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors duration-[110ms] active:scale-[0.98]"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
                <path d="M8 2.5V9.5M8 9.5L5.2 6.7M8 9.5L10.8 6.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2.5 11V12.5C2.5 13.05 2.95 13.5 3.5 13.5H12.5C13.05 13.5 13.5 13.05 13.5 12.5V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>{busy ? 'Exporting...' : 'Export .xlsx'}</span>
            </button>
          </div>
        </>
      }
    >
      {/* Top Filters (pinned) */}
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 flex flex-col gap-2.5 shrink-0">
        <div
          className={[
            'grid gap-3 items-end max-[640px]:grid-cols-1',
            showWorkspaceSelect
              ? 'grid-cols-[1fr_auto_156px]'
              : 'grid-cols-[auto_1fr]',
          ].join(' ')}
        >
          {showWorkspaceSelect && (
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                Workspace
              </span>
              <div className="relative">
                <select
                  aria-label="Workspace"
                  value={selectedTrackerId}
                  onChange={(e) => handleTrackerChange(e.target.value)}
                  className="w-full h-[30px] pl-2.5 pr-7 appearance-none rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  {trackers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <SelectChevron />
              </div>
            </label>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Status Scope
            </span>
            <div className="h-[30px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] inline-flex">
              {([
                { key: 'all', label: 'All' },
                { key: 'open', label: 'Open' },
                { key: 'completed', label: 'Completed' },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={statusScope === opt.key}
                  onClick={() => setStatusScope(opt.key)}
                  className={[
                    'px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors duration-[110ms]',
                    statusScope === opt.key
                      ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--ink-tertiary)] hover:text-[var(--ink-secondary)]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Date Range
            </span>
            <div className="relative">
              <select
                aria-label="Date Range"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as ExcelDateRangeMode)}
                className="w-full h-[30px] pl-2.5 pr-7 appearance-none rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="all_time">All time</option>
                <option value="this_month">This month</option>
                <option value="last_30d">Last 30 days</option>
                <option value="custom">Custom range</option>
              </select>
              <SelectChevron />
            </div>
          </label>
        </div>

        {dateRange !== 'all_time' && (
          <div className="flex items-center gap-2 flex-wrap">
            {dateRange === 'custom' && (
              <>
                <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--ink-secondary)]">
                  <span>From</span>
                  <input
                    type="date"
                    aria-label="Start date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-[26px] px-2 rounded-[5px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--ink-secondary)]">
                  <span>To</span>
                  <input
                    type="date"
                    aria-label="End date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-[26px] px-2 rounded-[5px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </label>
              </>
            )}
            <span className="text-[11px] text-[var(--ink-tertiary)]">
              Filtered {statusScope === 'completed' ? 'by completion date' : 'by created date'} ({tz})
            </span>
            {dateRange === 'custom' && customStart && customEnd && customStart > customEnd && (
              <span className="text-[11px] font-medium text-[var(--sla-breach-fg)]">
                Start date is after end date.
              </span>
            )}
          </div>
        )}
      </div>

      {/* Live Sheet Preview Strip */}
      <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-tertiary)] shrink-0">
              Sheet Preview
            </span>
            <span className="text-[10.5px] font-medium px-1.5 py-[1px] rounded-[4px] bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--ink-primary)] truncate max-w-[180px]">
              {tracker?.name || 'Records'}
            </span>
            {includeAudit && (
              <span className="text-[10.5px] font-medium px-1.5 py-[1px] rounded-[4px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] shrink-0">
                + Audit Log
              </span>
            )}
          </div>
          <span className="text-[10.5px] text-[var(--ink-tertiary)] shrink-0 max-[640px]:hidden">
            Drag rows or use arrows to reorder
          </span>
        </div>

        <div className="flex overflow-x-auto rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {enabledColumns.length === 0 ? (
            <div className="px-3 py-1.5 text-[11px] text-[var(--sla-breach-fg)]">
              Enable at least one column to export.
            </div>
          ) : (
            enabledColumns.map((col, idx) => (
              <div
                key={col.id}
                className="shrink-0 min-w-[78px] max-w-[140px] border-r last:border-r-0 border-[var(--border-subtle)] flex flex-col"
              >
                <span className="px-2 py-[1px] text-[9.5px] font-mono text-center text-[var(--ink-tertiary)] bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)]">
                  {excelColLetter(idx)}
                </span>
                <span className="px-2 py-1 text-[11px] font-medium text-[var(--ink-primary)] truncate text-center">
                  {col.label.trim() || 'Column'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Column Toolbar (pinned) */}
      <div className="px-4 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
            Columns
          </span>
          <div className="flex items-center gap-1 text-[11px]">
            <button
              type="button"
              disabled={allEnabled}
              onClick={() => handleSetAllEnabled(true)}
              className="px-1.5 py-[1px] rounded-[4px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40"
            >
              All
            </button>
            <span className="text-[var(--border-strong)]" aria-hidden="true">/</span>
            <button
              type="button"
              disabled={noneEnabled}
              onClick={() => handleSetAllEnabled(false)}
              className="px-1.5 py-[1px] rounded-[4px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40"
            >
              None
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddBlank}
            className="h-[25px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors duration-[110ms]"
          >
            + Blank Column
          </button>
          <button
            type="button"
            onClick={handleAddStatic}
            className="h-[25px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors duration-[110ms]"
          >
            + Fixed Column
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="h-[25px] px-2 rounded-[5px] text-[11.5px] font-medium text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms]"
          >
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Flat Hairline-Divided Column Editor */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border-subtle)]">
        {columns.map((col, idx) => {
          const removable = col.kind === 'blank' || col.kind === 'static';
          const defaultLabel = defaultLabelById.get(col.id);
          const isRenamed =
            Boolean(defaultLabel) &&
            col.label.trim().length > 0 &&
            col.label.trim() !== defaultLabel;
          const letter = colLettersById.get(col.id);
          const kindMeta = KIND_STYLES[col.kind];
          const isDragTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

          return (
            <div
              key={col.id}
              data-col-row="true"
              onDragStart={(e) => {
                if (!e.currentTarget.draggable) {
                  e.preventDefault();
                  return;
                }
                setDragIndex(idx);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(idx));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverIndex !== idx) setDragOverIndex(idx);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== idx) {
                  reorderColumns(dragIndex, idx);
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={(e) => {
                e.currentTarget.draggable = false;
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              className={[
                'group h-[38px] px-4 flex items-center gap-2 transition-colors duration-[110ms]',
                col.enabled ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]/60' : 'bg-[var(--bg-subtle)]/35 opacity-60 hover:opacity-85',
                dragIndex === idx ? 'opacity-40' : '',
                isDragTarget ? 'shadow-[inset_0_2px_0_0_var(--accent)]' : '',
              ].join(' ')}
            >
              {/* Drag Grip */}
              <span
                title="Drag to reorder"
                aria-hidden="true"
                onMouseDown={(e) => {
                  const row = e.currentTarget.closest<HTMLElement>('[data-col-row]');
                  if (row) row.draggable = true;
                }}
                onMouseUp={(e) => {
                  const row = e.currentTarget.closest<HTMLElement>('[data-col-row]');
                  if (row) row.draggable = false;
                }}
                className="text-[var(--ink-tertiary)]/55 group-hover:text-[var(--ink-tertiary)] cursor-grab active:cursor-grabbing shrink-0"
              >
                <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                  <circle cx="2.5" cy="3" r="1.1" />
                  <circle cx="7.5" cy="3" r="1.1" />
                  <circle cx="2.5" cy="7" r="1.1" />
                  <circle cx="7.5" cy="7" r="1.1" />
                  <circle cx="2.5" cy="11" r="1.1" />
                  <circle cx="7.5" cy="11" r="1.1" />
                </svg>
              </span>

              <Checkbox
                checked={col.enabled}
                onChange={() => handleToggleColumn(col.id)}
                ariaLabel={`Include ${col.label}`}
              />

              {/* Live Excel Column Letter */}
              <span
                aria-hidden="true"
                className={[
                  'w-[22px] text-center font-mono text-[10.5px] font-medium shrink-0',
                  letter ? 'text-[var(--ink-tertiary)]' : 'text-[var(--ink-tertiary)]/40',
                ].join(' ')}
              >
                {letter ?? '—'}
              </span>

              {/* Clean Inline Header Input */}
              <div className="flex-1 min-w-[120px] flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={`Header label for ${col.id}`}
                  value={col.label}
                  onChange={(e) => handleRenameColumn(col.id, e.target.value)}
                  placeholder="Column header"
                  className="flex-1 min-w-[80px] h-[26px] px-1.5 rounded-[5px] bg-transparent border border-transparent hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)]/70 focus:bg-[var(--bg-surface)] focus:border-[var(--accent)] text-[12.5px] font-medium text-[var(--ink-primary)] focus:outline-none transition-colors duration-[110ms]"
                />
                {isRenamed && (
                  <span className="text-[10.5px] text-[var(--ink-tertiary)] shrink-0 truncate max-w-[110px]">
                    from {defaultLabel}
                  </span>
                )}
              </div>

              {col.kind === 'static' && (
                <input
                  type="text"
                  aria-label={`Fixed value for ${col.label}`}
                  value={col.staticValue ?? ''}
                  onChange={(e) => handleStaticValueChange(col.id, e.target.value)}
                  placeholder="Value for all rows"
                  className="w-[144px] h-[25px] px-2 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)]"
                />
              )}

              <span
                className={[
                  'text-[10px] font-medium px-1.5 py-[2px] rounded-[4px] shrink-0',
                  kindMeta.className,
                ].join(' ')}
              >
                {kindMeta.label}
              </span>

              {/* Move Up/Down */}
              <div className="flex items-center gap-0.5 shrink-0 opacity-50 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-[110ms]">
                <button
                  type="button"
                  disabled={idx === 0}
                  aria-label={`Move ${col.label} up`}
                  onClick={() => handleMoveColumn(idx, -1)}
                  className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-25"
                >
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 10L8 6L12 10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  disabled={idx === columns.length - 1}
                  aria-label={`Move ${col.label} down`}
                  onClick={() => handleMoveColumn(idx, 1)}
                  className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-25"
                >
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {removable ? (
                <button
                  type="button"
                  aria-label={`Remove ${col.label}`}
                  onClick={() => handleRemoveColumn(col.id)}
                  className="w-5 h-5 shrink-0 rounded-[4px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--sla-breach-fg)]"
                >
                  ×
                </button>
              ) : (
                <span className="w-5 shrink-0" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Audit Option + Feedback (pinned) */}
      <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col gap-2 shrink-0">
        <div
          onClick={() => setIncludeAudit((prev) => !prev)}
          className="flex items-center gap-2.5 cursor-pointer select-none"
        >
          <Checkbox
            checked={includeAudit}
            onChange={setIncludeAudit}
            ariaLabel='Include Chain of Custody as "Audit Log" sheet'
          />
          <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
            <span className="text-[12px] font-medium text-[var(--ink-primary)]">
              Include Chain of Custody as &ldquo;Audit Log&rdquo; sheet
            </span>
            <span className="text-[11px] text-[var(--ink-tertiary)]">
              Adds a 2nd worksheet with timestamped edit history
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={[
              'px-2.5 py-1.5 rounded-[6px] border text-[11.5px]',
              feedback.kind === 'err'
                ? 'border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[var(--sla-breach-fg)]'
                : 'border-[var(--sla-ok-border)] bg-[var(--sla-ok-bg)] text-[var(--sla-ok-fg)]',
            ].join(' ')}
          >
            {feedback.text}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
