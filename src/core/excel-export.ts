import { TZDate } from '@date-fns/tz';
import { formatDisplayTimestamp } from './datetime';
import { evaluateItemSla } from './sla-engine';
import type {
  CalendarConfig,
  ExcelCellTone,
  ExcelCellValue,
  ExcelColumnConfig,
  ExcelColumnSpec,
  ExcelDateRangeMode,
  ExcelExportConfig,
  ExcelSheetSpec,
  ExcelStatusScope,
  Item,
  ItemEvent,
  Subtask,
  Tracker,
  WorkbookSpec,
} from './types';

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MIN_COL_WIDTH = 13;
const MAX_COL_WIDTH = 56;

export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_RE, '');
}

export function needsFormulaNeutralization(value: string): boolean {
  return FORMULA_PREFIX_RE.test(value);
}

function makeTextCell(
  raw: string,
  options?: { tone?: ExcelCellTone; wrapThreshold?: number }
): ExcelCellValue {
  const cleaned = stripControlChars(raw);
  if (cleaned.length === 0) {
    return { kind: 'empty' };
  }
  const wrapThreshold = options?.wrapThreshold ?? 48;
  const shouldWrap = cleaned.length > wrapThreshold || cleaned.includes('\n');
  return {
    kind: 'text',
    value: cleaned,
    ...(needsFormulaNeutralization(cleaned) ? { quote_prefix: true } : {}),
    ...(options?.tone ? { tone: options.tone } : {}),
    ...(shouldWrap ? { wrap: true } : {}),
  };
}

function toLocalYmd(ms: number, tz: string): string {
  const z = new TZDate(ms, tz);
  const y = String(z.getFullYear()).padStart(4, '0');
  const m = String(z.getMonth() + 1).padStart(2, '0');
  const d = String(z.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayYmdInTz(tz: string, date: Date = new Date()): string {
  return toLocalYmd(date.getTime(), tz);
}

function shiftLocalYmd(ymd: string, deltaDays: number): string {
  const match = YMD_RE.exec(ymd);
  if (!match) return ymd;
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays);
  const dt = new Date(utc);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLocalDatetimeCell(iso: string | null, tz: string): ExcelCellValue {
  if (!iso) return { kind: 'empty' };
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return { kind: 'empty' };
  const z = new TZDate(ms, tz);
  return {
    kind: 'datetime',
    year: z.getFullYear(),
    month: z.getMonth() + 1,
    day: z.getDate(),
    hour: z.getHours(),
    minute: z.getMinutes(),
    second: z.getSeconds(),
  };
}

function toDateCell(raw: string): ExcelCellValue {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'empty' };
  const match = YMD_RE.exec(trimmed);
  if (match) {
    return {
      kind: 'date',
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
    };
  }
  return makeTextCell(trimmed);
}

function cellDisplayWidth(cell: ExcelCellValue): number {
  switch (cell.kind) {
    case 'empty':
      return 0;
    case 'text': {
      const longestLine = cell.value
        .split('\n')
        .reduce((max, line) => Math.max(max, line.length), 0);
      return Math.ceil(longestLine * 1.12) + 3;
    }
    case 'number':
      return String(cell.value).length + 4;
    case 'date':
      return 14; // "mmm d, yyyy"
    case 'datetime':
      return 23; // "mmm d, yyyy h:mm AM/PM"
  }
}

function computeColumnSpecs(columns: ExcelColumnConfig[], rows: ExcelCellValue[][]): ExcelColumnSpec[] {
  return columns.map((col, idx) => {
    const header = stripControlChars(col.label.trim() || 'Column');
    let maxLen = Math.ceil(header.length * 1.1) + 6; // Room for AutoFilter chevron
    for (const row of rows) {
      const cell = row[idx];
      if (!cell) continue;
      const len = cellDisplayWidth(cell);
      if (len > maxLen) maxLen = len;
    }
    const width = Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, maxLen));
    return {
      header,
      width,
    };
  });
}

function slaStateTone(state: string): ExcelCellTone | undefined {
  switch (state) {
    case 'breach':
      return 'danger';
    case 'warn':
      return 'warn';
    case 'ok':
    case 'met':
      return 'ok';
    case 'paused':
      return 'muted';
    default:
      return undefined;
  }
}

function priorityTone(priority: Item['priority']): ExcelCellTone | undefined {
  switch (priority) {
    case 'urgent':
      return 'danger';
    case 'high':
      return 'warn';
    case 'low':
      return 'muted';
    default:
      return undefined;
  }
}

function slaStateLabel(state: string): string {
  switch (state) {
    case 'ok':
      return 'On Track';
    case 'warn':
      return 'Due Soon';
    case 'breach':
      return 'Overdue';
    case 'paused':
      return 'Paused';
    case 'met':
      return 'Met';
    default:
      return '';
  }
}

function priorityLabel(priority: Item['priority']): string {
  if (!priority) return '';
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

export function getDefaultExcelColumns(tracker: Tracker): ExcelColumnConfig[] {
  const cols: ExcelColumnConfig[] = [];

  if (tracker.traits.physical) {
    cols.push({ id: 'builtin:code', kind: 'builtin', label: 'Code', enabled: true });
  }
  cols.push({ id: 'builtin:title', kind: 'builtin', label: 'Title', enabled: true });
  if (tracker.traits.pipeline) {
    cols.push({
      id: 'builtin:status',
      kind: 'builtin',
      label: tracker.vocabulary.statusLabel || 'Status',
      enabled: true,
    });
  }
  cols.push({ id: 'builtin:priority', kind: 'builtin', label: 'Priority', enabled: true });

  if (tracker.traits.sla) {
    cols.push(
      { id: 'builtin:sla_tier', kind: 'builtin', label: 'SLA Tier', enabled: true },
      { id: 'builtin:sla_status', kind: 'builtin', label: 'SLA Status', enabled: true },
      { id: 'builtin:sla_due_at', kind: 'builtin', label: 'Target Due', enabled: true },
      { id: 'builtin:sla_completed_at', kind: 'builtin', label: 'Completed At', enabled: true }
    );
  }
  if (tracker.traits.metrics) {
    cols.push({ id: 'builtin:points', kind: 'builtin', label: 'Points', enabled: true });
  }
  if (tracker.traits.hierarchy) {
    cols.push({ id: 'builtin:subtasks_progress', kind: 'builtin', label: 'Sub-items', enabled: true });
  }

  for (const field of tracker.custom_fields) {
    if (field.archived) continue;
    cols.push({
      id: `cf:${field.id}`,
      kind: 'custom_field',
      fieldId: field.id,
      label: field.label,
      enabled: true,
    });
  }

  cols.push(
    { id: 'builtin:last_context_note', kind: 'builtin', label: 'Where I Left Off', enabled: true },
    { id: 'builtin:created_at', kind: 'builtin', label: 'Created', enabled: true },
    { id: 'builtin:updated_at', kind: 'builtin', label: 'Updated', enabled: true }
  );

  return cols;
}

export function resolveExcelColumns(
  tracker: Tracker,
  saved?: ExcelExportConfig
): ExcelColumnConfig[] {
  const defaults = getDefaultExcelColumns(tracker);
  if (!saved || !Array.isArray(saved.columns) || saved.columns.length === 0) {
    return defaults;
  }

  const defaultById = new Map(defaults.map((c) => [c.id, c]));
  const seenIds = new Set<string>();
  const resolved: ExcelColumnConfig[] = [];

  for (const col of saved.columns) {
    if (col.kind === 'blank' || col.kind === 'static') {
      if (seenIds.has(col.id)) continue;
      seenIds.add(col.id);
      resolved.push({
        id: col.id,
        kind: col.kind,
        label:
          col.label.trim().length > 0
            ? col.label
            : col.kind === 'blank'
              ? 'Remarks'
              : 'Column',
        ...(col.kind === 'static' ? { staticValue: col.staticValue ?? '' } : {}),
        enabled: Boolean(col.enabled),
      });
      continue;
    }

    const validDefault = defaultById.get(col.id);
    if (!validDefault || seenIds.has(col.id)) {
      continue; // Drop disabled traits or archived/deleted custom fields
    }
    seenIds.add(col.id);
    resolved.push({
      ...validDefault,
      label: col.label.trim().length > 0 ? col.label : validDefault.label,
      enabled: Boolean(col.enabled),
    });
  }

  for (const def of defaults) {
    if (!seenIds.has(def.id)) {
      resolved.push({ ...def });
    }
  }

  return resolved;
}

export interface FilterItemsForExcelInput {
  tracker: Tracker;
  items: Item[];
  statusScope: ExcelStatusScope;
  dateRange: ExcelDateRangeMode;
  customStart?: string;
  customEnd?: string;
  timezone: string;
  nowIso: string;
}

export function filterItemsForExcel(input: FilterItemsForExcelInput): Item[] {
  const { tracker, items, statusScope, dateRange, customStart, customEnd, timezone, nowIso } = input;
  const doneIds = new Set(
    tracker.statuses.filter((s) => s.category === 'done').map((s) => s.id)
  );

  let startYmd: string | null = null;
  let endYmd: string | null = null;
  const nowMs = Date.parse(nowIso);
  const todayYmd = Number.isFinite(nowMs) ? toLocalYmd(nowMs, timezone) : todayYmdInTz(timezone);

  if (dateRange === 'this_month') {
    startYmd = `${todayYmd.slice(0, 7)}-01`;
    endYmd = todayYmd;
  } else if (dateRange === 'last_30d') {
    startYmd = shiftLocalYmd(todayYmd, -29);
    endYmd = todayYmd;
  } else if (dateRange === 'custom') {
    startYmd = customStart && YMD_RE.test(customStart) ? customStart : null;
    endYmd = customEnd && YMD_RE.test(customEnd) ? customEnd : null;
  }

  return items.filter((item) => {
    if (item.tracker_id !== tracker.id || item.deleted_at !== null || item.is_archived === 1) {
      return false;
    }

    const isDone = doneIds.has(item.status_id);
    if (statusScope === 'open' && isDone) return false;
    if (statusScope === 'completed' && !isDone) return false;

    if (startYmd || endYmd) {
      const anchorIso =
        statusScope === 'completed' ? (item.sla_completed_at ?? item.updated_at) : item.created_at;
      const ms = Date.parse(anchorIso);
      if (!Number.isFinite(ms)) return false;
      const ymd = toLocalYmd(ms, timezone);
      if (startYmd && ymd < startYmd) return false;
      if (endYmd && ymd > endYmd) return false;
    }

    return true;
  });
}

export interface BuildWorkbookSpecInput {
  tracker: Tracker;
  items: Item[];
  columns: ExcelColumnConfig[];
  calendar: CalendarConfig;
  nowIso: string;
  includeAudit: boolean;
  subtasksByItemId?: Record<string, Subtask[]>;
  eventsByItemId?: Record<string, ItemEvent[]>;
}

export function buildWorkbookSpec(input: BuildWorkbookSpecInput): WorkbookSpec {
  const {
    tracker,
    items,
    columns,
    calendar,
    nowIso,
    includeAudit,
    subtasksByItemId = {},
    eventsByItemId = {},
  } = input;

  const tz = calendar.iana_timezone;
  const enabledCols = columns.filter((c) => c.enabled);
  const statusById = new Map(tracker.statuses.map((s) => [s.id, s]));
  const tierByKey = new Map(tracker.sla_rules.tiers.map((t) => [t.key, t]));
  const fieldById = new Map(tracker.custom_fields.filter((f) => !f.archived).map((f) => [f.id, f]));

  const rows: ExcelCellValue[][] = items.map((item) => {
    const slaSnapshot = tracker.traits.sla
      ? evaluateItemSla(item, tracker.sla_rules, calendar, nowIso)
      : null;

    return enabledCols.map((col): ExcelCellValue => {
      if (col.kind === 'blank') {
        return { kind: 'empty' };
      }
      if (col.kind === 'static') {
        return makeTextCell(col.staticValue ?? '');
      }
      if (col.kind === 'custom_field') {
        const fieldId = col.fieldId ?? col.id.replace(/^cf:/, '');
        const field = fieldById.get(fieldId);
        const raw = item.custom_values[fieldId];
        if (!field || raw === null || raw === undefined) {
          return { kind: 'empty' };
        }
        if (field.type === 'number') {
          if (typeof raw === 'number') {
            return Number.isFinite(raw) ? { kind: 'number', value: raw } : { kind: 'empty' };
          }
          const trimmed = String(raw).trim();
          if (!trimmed) {
            return { kind: 'empty' };
          }
          const num = Number(trimmed);
          return Number.isFinite(num) ? { kind: 'number', value: num } : { kind: 'empty' };
        }
        if (field.type === 'date') {
          return toDateCell(String(raw));
        }
        return makeTextCell(String(raw));
      }

      switch (col.id) {
        case 'builtin:code':
          return makeTextCell(item.code);
        case 'builtin:title':
          return makeTextCell(item.title, { wrapThreshold: 42 });
        case 'builtin:status':
          return makeTextCell(statusById.get(item.status_id)?.label ?? item.status_id);
        case 'builtin:priority':
          return makeTextCell(priorityLabel(item.priority), {
            tone: priorityTone(item.priority),
          });
        case 'builtin:sla_tier':
          return makeTextCell(
            item.sla_tier ? (tierByKey.get(item.sla_tier)?.label ?? item.sla_tier) : ''
          );
        case 'builtin:sla_status':
          return makeTextCell(slaSnapshot ? slaStateLabel(slaSnapshot.state) : '', {
            tone: slaSnapshot ? slaStateTone(slaSnapshot.state) : undefined,
          });
        case 'builtin:sla_due_at':
          return toLocalDatetimeCell(item.sla_due_at, tz);
        case 'builtin:sla_completed_at':
          return toLocalDatetimeCell(item.sla_completed_at, tz);
        case 'builtin:points':
          return item.points !== null && Number.isFinite(item.points)
            ? { kind: 'number', value: item.points }
            : { kind: 'empty' };
        case 'builtin:subtasks_progress': {
          const subs = (subtasksByItemId[item.id] ?? []).filter((s) => s.deleted_at === null);
          if (subs.length === 0) return { kind: 'empty' };
          const done = subs.filter((s) => s.done === 1).length;
          return makeTextCell(`${done}/${subs.length}`);
        }
        case 'builtin:last_context_note':
          return makeTextCell(item.last_context_note, { wrapThreshold: 42 });
        case 'builtin:created_at':
          return toLocalDatetimeCell(item.created_at, tz);
        case 'builtin:updated_at':
          return toLocalDatetimeCell(item.updated_at, tz);
        default:
          return { kind: 'empty' };
      }
    });
  });

  const exportedAtText = formatDisplayTimestamp(nowIso, tz) || nowIso;
  const recordWord = items.length === 1 ? 'record' : 'records';

  const sheets: ExcelSheetSpec[] = [
    {
      name: tracker.name,
      title: stripControlChars(tracker.name),
      subtitle: `Exported ${exportedAtText} (${tz}) · ${items.length} ${recordWord}`,
      columns: computeColumnSpecs(enabledCols, rows),
      rows,
    },
  ];

  if (includeAudit) {
    const auditCols: ExcelColumnConfig[] = [
      { id: 'audit:code', kind: 'builtin', label: 'Code', enabled: true },
      { id: 'audit:title', kind: 'builtin', label: 'Title', enabled: true },
      { id: 'audit:timestamp', kind: 'builtin', label: 'Timestamp', enabled: true },
      { id: 'audit:event', kind: 'builtin', label: 'Event', enabled: true },
      { id: 'audit:details', kind: 'builtin', label: 'Details', enabled: true },
      { id: 'audit:staff', kind: 'builtin', label: 'Staff', enabled: true },
    ];
    const auditRows: ExcelCellValue[][] = [];
    for (const item of items) {
      const events = eventsByItemId[item.id] ?? [];
      for (const evt of events) {
        auditRows.push([
          makeTextCell(item.code),
          makeTextCell(item.title, { wrapThreshold: 42 }),
          toLocalDatetimeCell(evt.created_at, tz),
          makeTextCell(evt.event_type),
          makeTextCell(evt.message),
          makeTextCell(evt.actor_name ?? ''),
        ]);
      }
    }
    const eventWord = auditRows.length === 1 ? 'event' : 'events';
    sheets.push({
      name: 'Audit Log',
      title: `${stripControlChars(tracker.name)} — Audit Log`,
      subtitle: `Chain of Custody · ${auditRows.length} ${eventWord} (${tz})`,
      columns: computeColumnSpecs(auditCols, auditRows),
      rows: auditRows,
    });
  }

  return { sheets };
}
