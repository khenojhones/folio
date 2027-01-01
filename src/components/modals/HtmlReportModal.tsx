import { save } from '@tauri-apps/plugin-dialog';
import { useEffect, useMemo, useState } from 'react';
import { formatDisplayTimestamp, nowIsoInTz } from '../../core/datetime';
import { generateHtmlReport } from '../../core/html-report';
import type { ItemEvent } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { ModalShell } from './ModalShell';
import { formatErr, slugify } from './modal-utils';

export function HtmlReportModal() {
  const {
    activeModal,
    setActiveModal,
    trackers,
    activeTracker,
    items,
    settings,
    client,
  } = useFolio();

  const isOpen = activeModal?.type === 'html_report';
  const requestedTrackerId =
    activeModal?.type === 'html_report' ? activeModal.trackerId : undefined;

  const [selectedTrackerId, setSelectedTrackerId] = useState<string>('');
  const [includeAudit, setIncludeAudit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const fallback = requestedTrackerId ?? activeTracker?.id ?? trackers[0]?.id ?? '';
    setSelectedTrackerId(fallback);
    setIncludeAudit(false);
    setBusy(false);
    setFeedback(null);
  }, [isOpen, requestedTrackerId, activeTracker?.id, trackers]);

  const tracker = useMemo(
    () => trackers.find((t) => t.id === selectedTrackerId) ?? null,
    [trackers, selectedTrackerId]
  );

  const trackerItems = useMemo(
    () =>
      items.filter(
        (i) =>
          i.tracker_id === selectedTrackerId && i.deleted_at === null && i.is_archived === 0
      ),
    [items, selectedTrackerId]
  );

  const handleClose = () => setActiveModal(null);
  const tz = settings.calendar_config.iana_timezone;
  const nowIso = nowIsoInTz(tz);

  const handleExport = async () => {
    if (!tracker) return;
    setBusy(true);
    setFeedback(null);
    try {
      const destPath = await save({
        defaultPath: `${slugify(tracker.name, 'folio-report')}-report.html`,
        title: 'Save Read-Only HTML Report',
        filters: [{ name: 'HTML Report', extensions: ['html'] }],
      });
      if (!destPath) return;

      const freshEvents: Record<string, ItemEvent[]> = {};
      if (includeAudit) {
        const rows = await client.listEventsForTracker(tracker.id);
        for (const evt of rows) {
          (freshEvents[evt.item_id] ??= []).push(evt);
        }
      }

      const html = generateHtmlReport({
        tracker,
        items: trackerItems,
        eventsByItemId: freshEvents,
        calendar: settings.calendar_config,
        includeAudit,
        generatedAtIso: nowIso,
      });

      await client.exportTextFile(destPath, html);
      setFeedback({ kind: 'ok', text: `Saved report to ${destPath}.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Failed to export HTML report.'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={isOpen}
      title="Export HTML Report"
      subtitle="Generate a self-contained offline report with zero external links."
      onClose={handleClose}
      width={480}
      footer={
        <>
          <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)] tabular-nums">
            {trackerItems.length} {trackerItems.length === 1 ? 'record' : 'records'}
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
              disabled={busy || !tracker}
              onClick={() => void handleExport()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50"
            >
              {busy ? 'Exporting...' : 'Export HTML Report'}
            </button>
          </div>
        </>
      }
    >
      <label className="flex flex-col gap-1">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Tracker
        </span>
        <select
          value={selectedTrackerId}
          onChange={(e) => setSelectedTrackerId(e.target.value)}
          className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)]"
        >
          {trackers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-[12.5px] text-[var(--ink-primary)] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={includeAudit}
          onChange={(e) => setIncludeAudit(e.target.checked)}
          className="w-4 h-4 accent-[var(--accent)]"
        />
        <span>Include Chain of Custody Log</span>
      </label>

      {/* Live Preview Metadata */}
      {tracker && (
        <div className="p-3 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] flex flex-col gap-1.5 text-[12px]">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
            Report Preview
          </div>
          <div>
            <span className="text-[var(--ink-tertiary)]">Tracker: </span>
            <span className="font-medium text-[var(--ink-primary)]">{tracker.name}</span>
          </div>
          <div>
            <span className="text-[var(--ink-tertiary)]">Records: </span>
            <span className="font-mono tabular-nums text-[var(--ink-primary)]">
              {trackerItems.length}
            </span>
          </div>
          <div>
            <span className="text-[var(--ink-tertiary)]">Generated: </span>
            <span className="font-mono tabular-nums text-[var(--ink-primary)]">
              {formatDisplayTimestamp(nowIso, tz)}
            </span>
          </div>
          <div>
            <span className="text-[var(--ink-tertiary)]">Timezone: </span>
            <span className="font-mono text-[var(--ink-primary)]">{tz}</span>
          </div>
          <div>
            <span className="text-[var(--ink-tertiary)]">Audit log: </span>
            <span className="text-[var(--ink-primary)]">
              {includeAudit ? 'Included' : 'Omitted'}
            </span>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={[
            'px-3 py-2 rounded-[7px] border text-[12px]',
            feedback.kind === 'err'
              ? 'border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[var(--sla-breach-fg)]'
              : 'border-[var(--sla-ok-border)] bg-[var(--sla-ok-bg)] text-[var(--sla-ok-fg)]',
          ].join(' ')}
        >
          {feedback.text}
        </div>
      )}
    </ModalShell>
  );
}
