import { detectLocalIanaTimezone } from './datetime';
import type {
  CalendarConfig,
  CustomFieldDef,
  InkName,
  SlaRules,
  Tracker,
  TrackerStatus,
  TrackerVocabulary,
  TraitFlags,
} from './types';

export interface InkDefinition {
  key: InkName;
  label: string;
  lightHex: string;
  darkHex: string;
}

export const INKS: InkDefinition[] = [
  { key: 'prussian', label: 'Prussian', lightHex: '#244cc8', darkHex: '#6c8eff' },
  { key: 'indigo', label: 'Indigo', lightHex: '#5d3fd3', darkHex: '#9a82ff' },
  { key: 'pine', label: 'Pine', lightHex: '#187556', darkHex: '#3ecf9a' },
  { key: 'terracotta', label: 'Terracotta', lightHex: '#c84b26', darkHex: '#f27a54' },
  { key: 'plum', label: 'Plum', lightHex: '#9b336b', darkHex: '#e879b4' },
];

export const DEFAULT_SLA_RULES: SlaRules = {
  tiers: [
    { key: '3d', label: 'Simple (3d)', workDays: 3 },
    { key: '7d', label: 'Complex (7d)', workDays: 7 },
    { key: '20d', label: 'Highly Technical (20d)', workDays: 20 },
  ],
  defaultTier: '3d',
  warningPct: 20,
};

export const DEFAULT_CALENDAR_CONFIG: CalendarConfig = {
  iana_timezone: detectLocalIanaTimezone(),
  work_days: [1, 2, 3, 4, 5],
  work_start: '08:00',
  work_end: '17:00',
  lunch_break: { start: '12:00', end: '13:00' },
  holidays: [],
};

export type PresetKey = 'office_sla' | 'software' | 'logbook' | 'personal';

export interface BlueprintPreset {
  key: PresetKey;
  name: string;
  description: string;
  ink: InkName;
  icon_key: string;
  traits: TraitFlags;
  vocabulary: TrackerVocabulary;
  statuses: TrackerStatus[];
  custom_fields: CustomFieldDef[];
  sla_rules: SlaRules;
}

export const BLUEPRINT_PRESETS: BlueprintPreset[] = [
  {
    key: 'office_sla',
    name: 'Office WIP & 3-7-20 SLA',
    description: 'Track incoming requests with working-day deadlines, control codes, and claim stubs.',
    ink: 'terracotta',
    icon_key: 'stamp',
    traits: {
      pipeline: true,
      sla: true,
      physical: true,
      hierarchy: true,
      metrics: false,
    },
    vocabulary: {
      statusLabel: 'Document Stage',
      placeholder: 'Log request or document... (@3d, @7d, @20d, @yesterday)',
      secondaryLabel: 'Applicant / Desk',
      codePrefix: 'D1',
      itemSingular: 'Record',
      itemPlural: 'Records',
    },
    statuses: [
      { id: 'received', label: 'Received', color: '#57534c', category: 'backlog' },
      { id: 'review', label: 'In Review', color: '#244cc8', category: 'active' },
      { id: 'for_signature', label: 'For Signature', color: '#5d3fd3', category: 'active' },
      { id: 'waiting', label: 'Waiting on Applicant', color: '#9f5407', category: 'paused' },
      { id: 'released', label: 'Released', color: '#0e7449', category: 'done' },
    ],
    custom_fields: [
      { id: 'fld_applicant', label: 'Applicant', type: 'text' },
      { id: 'fld_desk', label: 'Desk / Window', type: 'text' },
    ],
    sla_rules: DEFAULT_SLA_RULES,
  },
  {
    key: 'software',
    name: 'Software & Dev Work',
    description: 'Kanban stages, sub-items, and points rollup for engineering tasks and bugs.',
    ink: 'indigo',
    icon_key: 'code',
    traits: {
      pipeline: true,
      sla: false,
      physical: false,
      hierarchy: true,
      metrics: true,
    },
    vocabulary: {
      statusLabel: 'Issue Status',
      placeholder: 'Add task or bug... (@5pts, @high)',
      secondaryLabel: 'Area',
      codePrefix: 'ENG',
      itemSingular: 'Task',
      itemPlural: 'Tasks',
    },
    statuses: [
      { id: 'backlog', label: 'Backlog', color: '#878176', category: 'backlog' },
      { id: 'in_progress', label: 'In Progress', color: '#5d3fd3', category: 'active' },
      { id: 'blocked', label: 'Blocked', color: '#9f5407', category: 'paused' },
      { id: 'in_review', label: 'In Review', color: '#244cc8', category: 'active' },
      { id: 'done', label: 'Done', color: '#0e7449', category: 'done' },
    ],
    custom_fields: [
      {
        id: 'fld_area',
        label: 'Area',
        type: 'single_select',
        options: ['Frontend', 'Backend', 'Database', 'Infra'],
      },
      { id: 'fld_branch', label: 'Branch / Ref', type: 'text' },
    ],
    sla_rules: DEFAULT_SLA_RULES,
  },
  {
    key: 'logbook',
    name: 'Simple Record Logbook',
    description: 'Minimal chronological ledger with control codes and printable QR stickers.',
    ink: 'pine',
    icon_key: 'book',
    traits: {
      pipeline: false,
      sla: false,
      physical: true,
      hierarchy: false,
      metrics: false,
    },
    vocabulary: {
      statusLabel: 'Entry',
      placeholder: 'Log incoming mail, parcel, or record...',
      secondaryLabel: 'Sender / Source',
      codePrefix: 'LOG',
      itemSingular: 'Entry',
      itemPlural: 'Entries',
    },
    statuses: [
      { id: 'logged', label: 'Logged', color: '#187556', category: 'active' },
      { id: 'archived', label: 'Archived', color: '#57534c', category: 'done' },
    ],
    custom_fields: [
      { id: 'fld_sender', label: 'Sender', type: 'text' },
      { id: 'fld_recipient', label: 'Recipient', type: 'text' },
    ],
    sla_rules: DEFAULT_SLA_RULES,
  },
  {
    key: 'personal',
    name: 'Personal Tasks',
    description: 'Calm personal list with sub-tasks and simple progress stages.',
    ink: 'prussian',
    icon_key: 'check',
    traits: {
      pipeline: true,
      sla: false,
      physical: false,
      hierarchy: true,
      metrics: false,
    },
    vocabulary: {
      statusLabel: 'Status',
      placeholder: 'Add a task... (@high)',
      secondaryLabel: 'Context',
      codePrefix: 'PER',
      itemSingular: 'Task',
      itemPlural: 'Tasks',
    },
    statuses: [
      { id: 'todo', label: 'To Do', color: '#57534c', category: 'backlog' },
      { id: 'doing', label: 'Doing', color: '#244cc8', category: 'active' },
      { id: 'waiting', label: 'Waiting', color: '#9f5407', category: 'paused' },
      { id: 'done', label: 'Done', color: '#0e7449', category: 'done' },
    ],
    custom_fields: [{ id: 'fld_context', label: 'Context', type: 'text' }],
    sla_rules: DEFAULT_SLA_RULES,
  },
];

function generateUuid(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  // Pure JS RFC 4122 v4 fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getTrackerItemLabels(tracker: Tracker | null): {
  singular: string;
  plural: string;
} {
  if (!tracker) return { singular: 'Item', plural: 'Items' };
  const singular = tracker.vocabulary.itemSingular?.trim() || 'Item';
  const plural = tracker.vocabulary.itemPlural?.trim() || `${singular}s`;
  return { singular, plural };
}

export function createTrackerFromPreset(
  key: PresetKey,
  name: string,
  ink: InkName,
  nowIso: string,
  overrides?: {
    traits?: TraitFlags;
    vocabulary?: Partial<TrackerVocabulary>;
  }
): Tracker {
  const preset = BLUEPRINT_PRESETS.find((p) => p.key === key);
  if (!preset) {
    throw new Error(`Unknown blueprint preset: ${key}`);
  }
  return {
    id: generateUuid(),
    name: name.trim() || preset.name,
    ink,
    icon_key: preset.icon_key,
    traits: overrides?.traits ? { ...overrides.traits } : { ...preset.traits },
    vocabulary: {
      ...preset.vocabulary,
      ...(overrides?.vocabulary ?? {}),
    },
    statuses: preset.statuses.map((s) => ({ ...s })),
    custom_fields: preset.custom_fields.map((f) => ({
      ...f,
      ...(f.options ? { options: [...f.options] } : {}),
    })),
    sla_rules: {
      tiers: preset.sla_rules.tiers.map((t) => ({ ...t })),
      defaultTier: preset.sla_rules.defaultTier,
      warningPct: preset.sla_rules.warningPct,
    },
    next_seq: 1,
    sort_order: 0,
    is_archived: 0,
    deleted_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export function createCustomTracker(
  name: string,
  ink: InkName,
  traits: TraitFlags,
  nowIso: string
): Tracker {
  const cleanName = name.trim() || 'My Workspace';
  const prefix =
    cleanName
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'ITM';
  return {
    id: generateUuid(),
    name: cleanName,
    ink,
    icon_key: 'layers',
    traits: { ...traits },
    vocabulary: {
      statusLabel: 'Status',
      placeholder: traits.sla
        ? 'Add an item... (@3d, @7d, @high)'
        : traits.metrics
          ? 'Add an item... (@3pts, @high)'
          : 'Add an item...',
      secondaryLabel: 'Details',
      codePrefix: prefix,
      itemSingular: 'Item',
      itemPlural: 'Items',
    },
    statuses: [
      { id: 'todo', label: 'To Do', color: '#57534c', category: 'backlog' },
      { id: 'in_progress', label: 'In Progress', color: '#244cc8', category: 'active' },
      { id: 'waiting', label: 'Waiting', color: '#9f5407', category: 'paused' },
      { id: 'done', label: 'Done', color: '#0e7449', category: 'done' },
    ],
    custom_fields: [],
    sla_rules: {
      tiers: DEFAULT_SLA_RULES.tiers.map((t) => ({ ...t })),
      defaultTier: DEFAULT_SLA_RULES.defaultTier,
      warningPct: DEFAULT_SLA_RULES.warningPct,
    },
    next_seq: 1,
    sort_order: 0,
    is_archived: 0,
    deleted_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}
