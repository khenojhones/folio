import { describe, expect, it } from 'vitest';
import {
  buildWorkbookSpec,
  filterItemsForExcel,
  getDefaultExcelColumns,
  resolveExcelColumns,
} from './excel-export';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from './presets';
import type { ExcelExportConfig, Item, ItemEvent, Subtask } from './types';

function makeItem(trackerId: string, id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tracker_id: trackerId,
    code: 'D1-001',
    title: 'Sample Record',
    status_id: 'intake',
    priority: 'normal',
    last_context_note: '',
    custom_values: {},
    searchable_values_text: '',
    points: null,
    sla_tier: null,
    sla_started_at: null,
    sla_due_at: null,
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: '2027-01-01T09:00:00+08:00',
    updated_at: '2027-01-01T10:00:00+08:00',
    ...overrides,
  };
}

describe('excel-export', () => {
  it('derives default columns only from enabled traits and active custom fields', () => {
    const personal = createTrackerFromPreset('personal', 'My Tasks', 'pine', '2027-01-01T08:00:00+08:00');
    personal.custom_fields = [
      { id: 'fld_keep', label: 'Owner', type: 'text' },
      { id: 'fld_old', label: 'Legacy', type: 'text', archived: true },
    ];
    const cols = getDefaultExcelColumns(personal);
    const ids = cols.map((c) => c.id);

    expect(ids).toContain('builtin:title');
    expect(ids).toContain('builtin:subtasks_progress');
    expect(ids).toContain('cf:fld_keep');
    expect(ids).not.toContain('cf:fld_old');
    expect(ids).not.toContain('builtin:code');
    expect(ids).not.toContain('builtin:sla_due_at');
    expect(ids).not.toContain('builtin:points');
  });

  it('resolveExcelColumns preserves order/renames/blank/static, prunes disabled traits, appends new fields', () => {
    const tracker = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2027-01-01T08:00:00+08:00');
    tracker.traits = { ...tracker.traits, sla: false };
    tracker.custom_fields = [
      { id: 'fld_applicant', label: 'Applicant', type: 'text' },
      { id: 'fld_new', label: 'Permit Fee', type: 'number' },
    ];

    const saved: ExcelExportConfig = {
      statusScope: 'all',
      includeAudit: false,
      columns: [
        { id: 'builtin:code', kind: 'builtin', label: 'Control No.', enabled: true },
        { id: 'builtin:sla_due_at', kind: 'builtin', label: 'Due', enabled: true },
        { id: 'cf:fld_deleted', kind: 'custom_field', fieldId: 'fld_deleted', label: 'Old', enabled: true },
        { id: 'blank:remarks', kind: 'blank', label: 'Remarks', enabled: true },
        { id: 'static:unit', kind: 'static', label: 'Unit', staticValue: 'Permits Division', enabled: true },
        { id: 'builtin:title', kind: 'builtin', label: 'Particulars', enabled: false },
      ],
    };

    const resolved = resolveExcelColumns(tracker, saved);
    expect(resolved.slice(0, 4).map((c) => c.id)).toEqual([
      'builtin:code',
      'blank:remarks',
      'static:unit',
      'builtin:title',
    ]);
    expect(resolved[0].label).toBe('Control No.');
    expect(resolved[2].staticValue).toBe('Permits Division');
    expect(resolved[3].enabled).toBe(false);
    expect(resolved.some((c) => c.id === 'builtin:sla_due_at')).toBe(false);
    expect(resolved.some((c) => c.id === 'cf:fld_deleted')).toBe(false);
    expect(resolved.some((c) => c.id === 'cf:fld_new' && c.enabled)).toBe(true);
  });

  it('filterItemsForExcel filters by status scope and local-timezone date range', () => {
    const tracker = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2027-01-01T08:00:00+08:00');
    const doneStatus = tracker.statuses.find((s) => s.category === 'done')!;
    const activeStatus = tracker.statuses.find((s) => s.category === 'active')!;

    // 2026-12-31T23:30:00Z is 2027-01-01T07:30:00+08:00 (this month in Asia/Manila)
    const janOpen = makeItem(tracker.id, 'i1', {
      status_id: activeStatus.id,
      created_at: '2026-12-31T23:30:00Z',
    });
    const decOpen = makeItem(tracker.id, 'i2', {
      status_id: activeStatus.id,
      created_at: '2026-12-15T09:00:00+08:00',
    });
    const janDone = makeItem(tracker.id, 'i3', {
      status_id: doneStatus.id,
      created_at: '2026-12-01T09:00:00+08:00',
      sla_completed_at: '2027-01-01T10:00:00+08:00',
    });
    const deleted = makeItem(tracker.id, 'i4', { deleted_at: 123456 });

    const all = filterItemsForExcel({
      tracker,
      items: [janOpen, decOpen, janDone, deleted],
      statusScope: 'all',
      dateRange: 'this_month',
      timezone: 'Asia/Manila',
      nowIso: '2027-01-01T14:00:00+08:00',
    });
    expect(all.map((i) => i.id)).toEqual(['i1']);

    const completed = filterItemsForExcel({
      tracker,
      items: [janOpen, decOpen, janDone, deleted],
      statusScope: 'completed',
      dateRange: 'this_month',
      timezone: 'Asia/Manila',
      nowIso: '2027-01-01T14:00:00+08:00',
    });
    expect(completed.map((i) => i.id)).toEqual(['i3']);

    const custom = filterItemsForExcel({
      tracker,
      items: [janOpen, decOpen, janDone, deleted],
      statusScope: 'open',
      dateRange: 'custom',
      customStart: '2026-12-10',
      customEnd: '2026-12-20',
      timezone: 'Asia/Manila',
      nowIso: '2027-01-01T14:00:00+08:00',
    });
    expect(custom.map((i) => i.id)).toEqual(['i2']);
  });

  it('buildWorkbookSpec emits native cell types, neutralizes formulas, strips control chars, and adds Audit Log', () => {
    const tracker = createTrackerFromPreset('software', 'Core API', 'indigo', '2027-01-01T08:00:00+08:00');
    tracker.custom_fields = [
      { id: 'fld_amount', label: 'Amount', type: 'number' },
      { id: 'fld_target', label: 'Target Date', type: 'date' },
    ];
    const item = makeItem(tracker.id, 'i1', {
      title: '=SUM(A1:A2)\u0007',
      points: 5,
      status_id: tracker.statuses[0].id,
      custom_values: { fld_amount: 1250.5, fld_target: '2027-01-15' },
      created_at: '2026-12-31T23:45:00Z', // 2027-01-01 07:45:00 in Asia/Manila
    });
    const subtasks: Record<string, Subtask[]> = {
      i1: [
        { id: 's1', item_id: 'i1', text: 'One', done: 1, sort_order: 0, deleted_at: null, updated_at: item.updated_at },
        { id: 's2', item_id: 'i1', text: 'Two', done: 0, sort_order: 1, deleted_at: null, updated_at: item.updated_at },
      ],
    };
    const events: Record<string, ItemEvent[]> = {
      i1: [
        {
          id: 'e1',
          item_id: 'i1',
          tracker_id: tracker.id,
          event_type: 'created',
          message: 'Created record',
          actor_name: 'Maria S.',
          payload_json: null,
          created_at: item.created_at,
        },
      ],
    };

    const cols = [
      { id: 'builtin:title', kind: 'builtin' as const, label: 'Title', enabled: true },
      { id: 'builtin:points', kind: 'builtin' as const, label: 'Points', enabled: true },
      { id: 'builtin:subtasks_progress', kind: 'builtin' as const, label: 'Sub-items', enabled: true },
      { id: 'cf:fld_amount', kind: 'custom_field' as const, fieldId: 'fld_amount', label: 'Amount', enabled: true },
      { id: 'cf:fld_target', kind: 'custom_field' as const, fieldId: 'fld_target', label: 'Target Date', enabled: true },
      { id: 'builtin:created_at', kind: 'builtin' as const, label: 'Created', enabled: true },
      { id: 'blank:sig', kind: 'blank' as const, label: 'Signature', enabled: true },
      { id: 'static:dept', kind: 'static' as const, label: 'Dept', staticValue: 'IT', enabled: true },
    ];

    const spec = buildWorkbookSpec({
      tracker,
      items: [item],
      columns: cols,
      calendar: { ...DEFAULT_CALENDAR_CONFIG, iana_timezone: 'Asia/Manila' },
      nowIso: '2027-01-01T14:00:00+08:00',
      includeAudit: true,
      subtasksByItemId: subtasks,
      eventsByItemId: events,
    });

    expect(spec.sheets).toHaveLength(2);
    expect(spec.sheets[0].title).toBe('Core API');
    expect(spec.sheets[0].subtitle).toContain('1 record');
    expect(spec.sheets[0].subtitle).toContain('Asia/Manila');

    const row = spec.sheets[0].rows[0];
    expect(row[0]).toEqual({ kind: 'text', value: '=SUM(A1:A2)', quote_prefix: true });
    expect(row[1]).toEqual({ kind: 'number', value: 5 });
    expect(row[2]).toEqual({ kind: 'text', value: '1/2' });
    expect(row[3]).toEqual({ kind: 'number', value: 1250.5 });
    expect(row[4]).toEqual({ kind: 'date', year: 2027, month: 1, day: 15 });
    expect(row[5]).toEqual({ kind: 'datetime', year: 2027, month: 1, day: 1, hour: 7, minute: 45, second: 0 });
    expect(row[6]).toEqual({ kind: 'empty' });
    expect(row[7]).toEqual({ kind: 'text', value: 'IT' });

    expect(spec.sheets[1].name).toBe('Audit Log');
    expect(spec.sheets[1].title).toBe('Core API — Audit Log');
    expect(spec.sheets[1].subtitle).toContain('1 event');
    expect(spec.sheets[1].rows).toHaveLength(1);
  });

  it('assigns semantic tones for SLA status and priority and wraps long titles', () => {
    const tracker = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2027-01-01T08:00:00+08:00');
    const longTitle = 'Comprehensive Environmental Compliance Endorsement for Solar Rooftop Array Phase Two';
    const item = makeItem(tracker.id, 'i-urgent', {
      title: longTitle,
      priority: 'urgent',
      status_id: tracker.statuses.find((s) => s.category === 'active')!.id,
      sla_tier: tracker.sla_rules.defaultTier,
      sla_started_at: '2026-12-20T09:00:00+08:00',
      sla_due_at: '2026-12-23T09:00:00+08:00',
    });

    const spec = buildWorkbookSpec({
      tracker,
      items: [item],
      columns: [
        { id: 'builtin:title', kind: 'builtin', label: 'Title', enabled: true },
        { id: 'builtin:priority', kind: 'builtin', label: 'Priority', enabled: true },
        { id: 'builtin:sla_status', kind: 'builtin', label: 'SLA Status', enabled: true },
      ],
      calendar: { ...DEFAULT_CALENDAR_CONFIG, iana_timezone: 'Asia/Manila' },
      nowIso: '2027-01-01T14:00:00+08:00',
      includeAudit: false,
    });

    const [titleCell, priorityCell, slaCell] = spec.sheets[0].rows[0];
    expect(titleCell).toMatchObject({ kind: 'text', wrap: true });
    expect(priorityCell).toEqual({ kind: 'text', value: 'Urgent', tone: 'danger' });
    expect(slaCell).toEqual({ kind: 'text', value: 'Overdue', tone: 'danger' });
  });

  it('treats empty or whitespace numeric custom field values as empty, preserving literal 0', () => {
    const tracker = createTrackerFromPreset('personal', 'Tasks', 'pine', '2027-01-01T08:00:00+08:00');
    tracker.custom_fields = [{ id: 'fld_qty', label: 'Qty', type: 'number' }];

    const cols = [{ id: 'cf:fld_qty', kind: 'custom_field' as const, fieldId: 'fld_qty', label: 'Qty', enabled: true }];
    const items = [
      makeItem(tracker.id, 'i-empty', { custom_values: { fld_qty: '' } }),
      makeItem(tracker.id, 'i-space', { custom_values: { fld_qty: '   ' } }),
      makeItem(tracker.id, 'i-zero', { custom_values: { fld_qty: 0 } }),
    ];

    const spec = buildWorkbookSpec({
      tracker,
      items,
      columns: cols,
      calendar: { ...DEFAULT_CALENDAR_CONFIG, iana_timezone: 'Asia/Manila' },
      nowIso: '2027-01-01T14:00:00+08:00',
      includeAudit: false,
    });

    expect(spec.sheets[0].rows[0][0]).toEqual({ kind: 'empty' });
    expect(spec.sheets[0].rows[1][0]).toEqual({ kind: 'empty' });
    expect(spec.sheets[0].rows[2][0]).toEqual({ kind: 'number', value: 0 });
  });
});
