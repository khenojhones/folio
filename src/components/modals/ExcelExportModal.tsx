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
import { ModalShell } from './ModalShell';

const KIND_LABELS: Record<ExcelColumnKind, string> = {
  builtin: 'Field',
  custom_field: 'Custom',
  blank: 'Blank',
  static: 'Fixed',
};

function slugify(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'folio-export';
}

function makeColId(prefix: 'blank' | 'static'): string {
  return `${prefix}:${Math.random().toString(36).slice(2, 9)}`;
}

function formatErr(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export function ExcelExportModal() {
  const {
    activeModal,
    setActiveModal,
    trackers,
    activeTracker,
    items,
    subtasksByItemId,
    eventsByItemId,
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
  }, [isOpen, requestedTrackerId, activeTracker?.id]);

  const tracker = useMemo(
    () => trackers.find((t) => t.id === selectedTrackerId) ?? null,
    [trackers, selectedTrackerId]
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

  const enabledCount = useMemo(
    () => columns.filter((c) => c.enabled).length,
    [columns]
  );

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

  const handleRenameColumn = (id: string, label: string) => {
    setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, label } : c)));
  };

  const handleStaticValueChange = (id: string, staticValue: string) => {
    setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, staticValue } : c)));
  };

  const handleMoveColumn = (index: number, delta: -1 | 1) => {
    setColumns((prev) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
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
        defaultPath: `${slugify(tracker.name)}-${today}.xlsx`,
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

      const mergedSubtasks: Record<string, Subtask[]> = { ...subtasksByItemId };
      if (needSubtasks) {
        await Promise.all(
          filteredItems.map(async (item) => {
            if (!mergedSubtasks[item.id]) {
              mergedSubtasks[item.id] = await client.listSubtasks(item.id);
            }
          })
        );
      }

      const mergedEvents: Record<string, ItemEvent[]> = { ...eventsByItemId };
      if (includeAudit) {
        await Promise.all(
          filteredItems.map(async (item) => {
            if (!mergedEvents[item.id]) {
              mergedEvents[item.id] = await client.listEvents(item.id);
            }
          })
        );
      }

      const workbook = buildWorkbookSpec({
        tracker,
        items: filteredItems,
        columns,
        calendar: settings.calendar_config,
        nowIso: exportNowIso,
        includeAudit,
        subtasksByItemId: mergedSubtasks,
        eventsByItemId: mergedEvents,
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

  return (
    <ModalShell
      open={isOpen}
      title="Export Excel (.xlsx)"
      subtitle="Customize columns per workspace. Layouts are saved automatically for next time."
      onClose={handleClose}
      width={680}
      height={560}
      bodyClassName="flex-1 min-h-0 overflow-hidden flex flex-col"
      footer={
        <>
          <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)] tabular-nums">
            {filteredItems.length} {filteredItems.length === 1 ? 'record' : 'records'} ·{' '}
            {enabledCount} {enabledCount === 1 ? 'column' : 'columns'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !tracker || filteredItems.length === 0 || enabledCount === 0}
              onClick={() => void handleExport()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50"
            >
              {busy ? 'Exporting...' : 'Export .xlsx'}
            </button>
          </div>
        </>
      }
    >
      {/* Top Filters (pinned) */}
      <div className="p-3.5 pb-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 flex flex-col gap-2.5 shrink-0">
        <div className="grid grid-cols-[1fr_auto_150px] gap-2.5 items-end max-[640px]:grid-cols-1">
          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Workspace
            </span>
            <select
              aria-label="Workspace"
              value={selectedTrackerId}
              onChange={(e) => handleTrackerChange(e.target.value)}
              className="h-[30px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
            >
              {trackers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Status Scope
            </span>
            <div className="h-[30px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex">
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

          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Date Range
            </span>
            <select
              aria-label="Date Range"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as ExcelDateRangeMode)}
              className="h-[30px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
            >
              <option value="all_time">All time</option>
              <option value="this_month">This month</option>
              <option value="last_30d">Last 30 days</option>
              <option value="custom">Custom range</option>
            </select>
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
                    className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--ink-secondary)]">
                  <span>To</span>
                  <input
                    type="date"
                    aria-label="End date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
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

      {/* Column Toolbar (pinned) */}
      <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap shrink-0">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Dynamic Columns
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddBlank}
            className="h-[25px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)]"
          >
            + Blank Column
          </button>
          <button
            type="button"
            onClick={handleAddStatic}
            className="h-[25px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)]"
          >
            + Fixed Column
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="h-[25px] px-2 rounded-[5px] text-[11.5px] font-medium text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Scrollable Column Editor */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 flex flex-col gap-1.5">
        {columns.map((col, idx) => {
          const removable = col.kind === 'blank' || col.kind === 'static';
          return (
            <div
              key={col.id}
              className={[
                'min-h-[36px] px-2 py-1 rounded-[7px] border flex items-center gap-2 transition-colors duration-[110ms]',
                col.enabled
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  : 'border-transparent bg-[var(--bg-subtle)]/60 opacity-70',
              ].join(' ')}
            >
              <input
                type="checkbox"
                checked={col.enabled}
                aria-label={`Include ${col.label}`}
                onChange={() => handleToggleColumn(col.id)}
                className="w-3.5 h-3.5 shrink-0 accent-[var(--accent)]"
              />

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  aria-label={`Move ${col.label} up`}
                  onClick={() => handleMoveColumn(idx, -1)}
                  className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30"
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
                  className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30"
                >
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              <input
                type="text"
                aria-label={`Header label for ${col.id}`}
                value={col.label}
                onChange={(e) => handleRenameColumn(col.id, e.target.value)}
                placeholder="Column header"
                className="flex-1 min-w-[120px] h-[26px] px-2 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
              />

              {col.kind === 'static' && (
                <input
                  type="text"
                  aria-label={`Fixed value for ${col.label}`}
                  value={col.staticValue ?? ''}
                  onChange={(e) => handleStaticValueChange(col.id, e.target.value)}
                  placeholder="Fixed cell value"
                  className="w-[140px] h-[26px] px-2 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              )}

              <span className="text-[10px] font-medium px-1.5 py-[2px] rounded-[4px] bg-[var(--bg-subtle)] text-[var(--ink-tertiary)] shrink-0">
                {KIND_LABELS[col.kind]}
              </span>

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
      <div className="px-3.5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col gap-2 shrink-0">
        <label className="flex items-center gap-2 text-[12px] text-[var(--ink-primary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeAudit}
            onChange={(e) => setIncludeAudit(e.target.checked)}
            className="w-3.5 h-3.5 accent-[var(--accent)]"
          />
          <span>Include Chain of Custody as &ldquo;Audit Log&rdquo; sheet</span>
        </label>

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
