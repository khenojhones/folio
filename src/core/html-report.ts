import { formatDisplayTimestamp } from './datetime';
import type { CalendarConfig, Item, ItemEvent, Tracker } from './types';

export interface HtmlReportInput {
  tracker: Tracker;
  items: Item[];
  eventsByItemId: Record<string, ItemEvent[]>;
  calendar: CalendarConfig;
  includeAudit: boolean;
  generatedAtIso: string;
  slaLabelsByItemId?: Record<string, string>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatOptionalTimestamp(iso: string | null, tz: string): string {
  if (!iso) {
    return '—';
  }
  const formatted = formatDisplayTimestamp(iso, tz);
  return formatted || '—';
}

export function generateHtmlReport(input: HtmlReportInput): string {
  const { tracker, items, eventsByItemId, calendar, includeAudit, generatedAtIso, slaLabelsByItemId } = input;
  const tz = calendar.iana_timezone;
  const activeFields = tracker.custom_fields.filter((f) => !f.archived);
  const statusById = new Map(tracker.statuses.map((s) => [s.id, s]));

  const headerCells: string[] = ['<th>Code</th>', '<th>Title</th>'];
  if (tracker.traits.pipeline) {
    headerCells.push(`<th>${escapeHtml(tracker.vocabulary.statusLabel)}</th>`);
  }
  if (tracker.traits.sla) {
    headerCells.push('<th>SLA / Due</th>');
  }
  if (tracker.traits.metrics) {
    headerCells.push('<th class="num">Points</th>');
  }
  for (const field of activeFields) {
    headerCells.push(`<th>${escapeHtml(field.label)}</th>`);
  }
  headerCells.push('<th>Updated</th>');

  const itemRows = items
    .map((item) => {
      const cells: string[] = [
        `<td class="mono">${escapeHtml(item.code)}</td>`,
        `<td><div class="item-title">${escapeHtml(item.title)}</div>${
          item.last_context_note.trim()
            ? `<div class="context-note">${escapeHtml(item.last_context_note)}</div>`
            : ''
        }</td>`,
      ];

      if (tracker.traits.pipeline) {
        const statusLabel = statusById.get(item.status_id)?.label ?? item.status_id;
        cells.push(`<td><span class="pill">${escapeHtml(statusLabel)}</span></td>`);
      }

      if (tracker.traits.sla) {
        const label =
          slaLabelsByItemId?.[item.id] ?? formatOptionalTimestamp(item.sla_due_at, tz);
        cells.push(`<td class="mono">${escapeHtml(label)}</td>`);
      }

      if (tracker.traits.metrics) {
        const pts = item.points === null ? '—' : String(item.points);
        cells.push(`<td class="mono num">${escapeHtml(pts)}</td>`);
      }

      for (const field of activeFields) {
        const rawVal = item.custom_values[field.id];
        const display =
          rawVal === null || rawVal === undefined || String(rawVal).trim() === ''
            ? '—'
            : String(rawVal);
        cells.push(`<td>${escapeHtml(display)}</td>`);
      }

      cells.push(
        `<td class="mono nowrap">${escapeHtml(formatOptionalTimestamp(item.updated_at, tz))}</td>`
      );

      return `<tr>${cells.join('')}</tr>`;
    })
    .join('\n');

  const emptyRow =
    items.length === 0
      ? `<tr><td colspan="${headerCells.length}" class="empty">No items included in this report.</td></tr>`
      : itemRows;

  let auditSection = '';
  if (includeAudit) {
    const auditBlocks = items
      .map((item) => {
        const events = eventsByItemId[item.id] ?? [];
        if (events.length === 0) {
          return '';
        }
        const rows = events
          .map((evt) => {
            const actor = evt.actor_name ? escapeHtml(evt.actor_name) : '—';
            const when = escapeHtml(formatOptionalTimestamp(evt.created_at, tz));
            return [
              '<tr>',
              `<td class="mono nowrap">${when}</td>`,
              `<td class="mono">${escapeHtml(evt.event_type)}</td>`,
              `<td>${escapeHtml(evt.message)}</td>`,
              `<td>${actor}</td>`,
              '</tr>',
            ].join('');
          })
          .join('\n');

        return [
          '<div class="audit-item">',
          `<h3><span class="mono">${escapeHtml(item.code)}</span> ${escapeHtml(item.title)}</h3>`,
          '<table class="audit-table">',
          '<thead><tr><th>Timestamp</th><th>Event</th><th>Details</th><th>Actor</th></tr></thead>',
          `<tbody>${rows}</tbody>`,
          '</table>',
          '</div>',
        ].join('\n');
      })
      .filter(Boolean)
      .join('\n');

    auditSection = [
      '<section class="audit-section">',
      '<h2>Chain of Custody</h2>',
      auditBlocks || '<p class="muted">No audit events recorded for these items.</p>',
      '</section>',
    ].join('\n');
  }

  const generatedDisplay = escapeHtml(formatOptionalTimestamp(generatedAtIso, tz));
  const trackerName = escapeHtml(tracker.name);
  const timezoneLabel = escapeHtml(tz);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${trackerName} — Folio Report</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 28px;
    background: #f1efe9;
    color: #181715;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    font-size: 13px;
    line-height: 1.45;
  }
  .sheet {
    max-width: 1120px;
    margin: 0 auto;
    background: #ffffff;
    border: 1px solid #ded9cf;
    border-radius: 8px;
    padding: 28px 32px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    padding-bottom: 16px;
    margin-bottom: 20px;
    border-bottom: 1px solid #ded9cf;
  }
  h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #181715;
  }
  h2 {
    margin: 28px 0 12px;
    font-size: 15px;
    font-weight: 600;
    color: #181715;
    padding-bottom: 6px;
    border-bottom: 1px solid #ded9cf;
  }
  h3 {
    margin: 16px 0 8px;
    font-size: 13px;
    font-weight: 600;
    color: #181715;
  }
  .meta {
    text-align: right;
    color: #57534c;
    font-size: 12px;
  }
  .muted { color: #57534c; font-size: 12px; }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    font-size: 12px;
  }
  .num { text-align: right; }
  .nowrap { white-space: nowrap; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12.5px;
  }
  th, td {
    text-align: left;
    vertical-align: top;
    padding: 8px 10px;
    border-bottom: 1px solid #e8e4dc;
  }
  th {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #57534c;
    background: #f8f6f2;
    border-bottom: 1px solid #ded9cf;
  }
  .item-title { font-weight: 500; color: #181715; }
  .context-note { margin-top: 2px; font-size: 11.5px; color: #57534c; }
  .pill {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
    background: #f1efe9;
    color: #181715;
    border: 1px solid #ded9cf;
    white-space: nowrap;
  }
  .empty { text-align: center; color: #57534c; padding: 20px; }
  .audit-item { margin-bottom: 18px; page-break-inside: avoid; }
  .audit-table th, .audit-table td { padding: 6px 8px; font-size: 11.5px; }
  footer {
    margin-top: 24px;
    padding-top: 12px;
    border-top: 1px solid #ded9cf;
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: #57534c;
  }
  @media print {
    body { background: #ffffff; padding: 0; }
    .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
  }
</style>
</head>
<body>
<div class="sheet">
  <header>
    <div>
      <h1>${trackerName}</h1>
      <div class="muted">${items.length} ${items.length === 1 ? 'record' : 'records'}</div>
    </div>
    <div class="meta">
      <div>Generated ${generatedDisplay}</div>
      <div>Timezone: ${timezoneLabel}</div>
    </div>
  </header>
  <table>
    <thead><tr>${headerCells.join('')}</tr></thead>
    <tbody>
${emptyRow}
    </tbody>
  </table>
  ${auditSection}
  <footer>
    <span>Folio offline report</span>
    <span>${generatedDisplay}</span>
  </footer>
</div>
</body>
</html>`;
}
