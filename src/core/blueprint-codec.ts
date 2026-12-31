import type {
  BlueprintFile,
  BlueprintPayload,
  CustomFieldDef,
  CustomFieldType,
  InkName,
  SlaRules,
  SlaTier,
  StatusCategory,
  Tracker,
  TrackerStatus,
  TrackerVocabulary,
  TraitFlags,
  TraitKey,
} from './types';

const VALID_INKS: ReadonlySet<string> = new Set<InkName>([
  'prussian',
  'indigo',
  'pine',
  'terracotta',
  'plum',
]);

const VALID_STATUS_CATEGORIES: ReadonlySet<string> = new Set<StatusCategory>([
  'backlog',
  'active',
  'paused',
  'done',
]);

const VALID_FIELD_TYPES: ReadonlySet<string> = new Set<CustomFieldType>([
  'text',
  'single_select',
  'date',
  'number',
]);

const TRAIT_KEYS: readonly TraitKey[] = [
  'pipeline',
  'sla',
  'physical',
  'hierarchy',
  'metrics',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function generateUuid(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function cloneTraits(traits: TraitFlags): TraitFlags {
  return {
    pipeline: traits.pipeline,
    sla: traits.sla,
    physical: traits.physical,
    hierarchy: traits.hierarchy,
    metrics: traits.metrics,
  };
}

function cloneVocabulary(vocab: TrackerVocabulary): TrackerVocabulary {
  return {
    statusLabel: vocab.statusLabel,
    placeholder: vocab.placeholder,
    secondaryLabel: vocab.secondaryLabel,
    codePrefix: vocab.codePrefix,
    ...(vocab.itemSingular !== undefined ? { itemSingular: vocab.itemSingular } : {}),
    ...(vocab.itemPlural !== undefined ? { itemPlural: vocab.itemPlural } : {}),
  };
}

function cloneStatuses(statuses: TrackerStatus[]): TrackerStatus[] {
  return statuses.map((s) => ({
    id: s.id,
    label: s.label,
    color: s.color,
    category: s.category,
  }));
}

function cloneCustomFields(fields: CustomFieldDef[]): CustomFieldDef[] {
  return fields.map((f) => ({
    id: f.id,
    label: f.label,
    type: f.type,
    ...(f.options ? { options: [...f.options] } : {}),
    ...(f.archived !== undefined ? { archived: f.archived } : {}),
  }));
}

function cloneSlaRules(slaRules: SlaRules): SlaRules {
  return {
    tiers: slaRules.tiers.map((t) => ({
      key: t.key,
      label: t.label,
      workDays: t.workDays,
    })),
    defaultTier: slaRules.defaultTier,
    warningPct: slaRules.warningPct,
  };
}

/**
 * Exports only portable tracker configuration to a `.blueprint.json` structure.
 * Deliberately copies an explicit allow-list so runtime/private fields can never leak.
 */
export function exportBlueprint(tracker: Tracker, exportedAtIso: string): BlueprintFile {
  const blueprint: BlueprintPayload = {
    name: tracker.name,
    ink: tracker.ink,
    iconKey: tracker.icon_key,
    traits: cloneTraits(tracker.traits),
    vocabulary: cloneVocabulary(tracker.vocabulary),
    statuses: cloneStatuses(tracker.statuses),
    customFields: cloneCustomFields(tracker.custom_fields),
    slaRules: cloneSlaRules(tracker.sla_rules),
  };

  return {
    format: 'folio-blueprint',
    schemaVersion: 1,
    exportedAt: exportedAtIso,
    blueprint,
  };
}

export type ParseBlueprintResult =
  | { ok: true; blueprint: BlueprintFile }
  | { ok: false; error: string };

export function parseBlueprint(json: string): ParseBlueprintResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  if (!isRecord(raw)) {
    return { ok: false, error: 'Blueprint file must be a JSON object.' };
  }
  if (raw.format !== 'folio-blueprint') {
    return { ok: false, error: 'Unsupported file format; expected "folio-blueprint".' };
  }
  if (raw.schemaVersion !== 1) {
    return { ok: false, error: 'Unsupported blueprint schemaVersion; expected 1.' };
  }
  if (typeof raw.exportedAt !== 'string' || raw.exportedAt.trim().length === 0) {
    return { ok: false, error: 'Missing or invalid exportedAt timestamp.' };
  }
  if (!isRecord(raw.blueprint)) {
    return { ok: false, error: 'Missing or invalid blueprint object.' };
  }

  const bp = raw.blueprint;

  if (typeof bp.name !== 'string' || bp.name.trim().length === 0) {
    return { ok: false, error: 'Blueprint name must be a non-empty string.' };
  }
  if (typeof bp.ink !== 'string' || !VALID_INKS.has(bp.ink)) {
    return { ok: false, error: 'Blueprint ink is not a supported Fountain Ink.' };
  }
  if (typeof bp.iconKey !== 'string' || bp.iconKey.trim().length === 0) {
    return { ok: false, error: 'Blueprint iconKey must be a non-empty string.' };
  }

  if (!isRecord(bp.traits)) {
    return { ok: false, error: 'Blueprint traits must be an object.' };
  }
  for (const key of TRAIT_KEYS) {
    if (typeof bp.traits[key] !== 'boolean') {
      return { ok: false, error: `Blueprint trait "${key}" must be a boolean.` };
    }
  }
  const traits: TraitFlags = {
    pipeline: bp.traits.pipeline as boolean,
    sla: bp.traits.sla as boolean,
    physical: bp.traits.physical as boolean,
    hierarchy: bp.traits.hierarchy as boolean,
    metrics: bp.traits.metrics as boolean,
  };

  if (!isRecord(bp.vocabulary)) {
    return { ok: false, error: 'Blueprint vocabulary must be an object.' };
  }
  for (const key of ['statusLabel', 'placeholder', 'secondaryLabel', 'codePrefix'] as const) {
    if (typeof bp.vocabulary[key] !== 'string') {
      return { ok: false, error: `Blueprint vocabulary.${key} must be a string.` };
    }
  }
  const vocabulary: TrackerVocabulary = {
    statusLabel: bp.vocabulary.statusLabel as string,
    placeholder: bp.vocabulary.placeholder as string,
    secondaryLabel: bp.vocabulary.secondaryLabel as string,
    codePrefix: bp.vocabulary.codePrefix as string,
    ...(typeof bp.vocabulary.itemSingular === 'string'
      ? { itemSingular: bp.vocabulary.itemSingular }
      : {}),
    ...(typeof bp.vocabulary.itemPlural === 'string'
      ? { itemPlural: bp.vocabulary.itemPlural }
      : {}),
  };

  if (!Array.isArray(bp.statuses) || bp.statuses.length === 0) {
    return { ok: false, error: 'Blueprint statuses must be a non-empty array.' };
  }
  const statuses: TrackerStatus[] = [];
  for (let i = 0; i < bp.statuses.length; i += 1) {
    const entry = bp.statuses[i];
    if (!isRecord(entry)) {
      return { ok: false, error: `Blueprint status at index ${i} must be an object.` };
    }
    if (
      typeof entry.id !== 'string' ||
      entry.id.trim().length === 0 ||
      typeof entry.label !== 'string' ||
      typeof entry.color !== 'string' ||
      typeof entry.category !== 'string' ||
      !VALID_STATUS_CATEGORIES.has(entry.category)
    ) {
      return { ok: false, error: `Blueprint status at index ${i} is invalid.` };
    }
    statuses.push({
      id: entry.id,
      label: entry.label,
      color: entry.color,
      category: entry.category as StatusCategory,
    });
  }

  if (!Array.isArray(bp.customFields)) {
    return { ok: false, error: 'Blueprint customFields must be an array.' };
  }
  const customFields: CustomFieldDef[] = [];
  for (let i = 0; i < bp.customFields.length; i += 1) {
    const field = bp.customFields[i];
    if (!isRecord(field)) {
      return { ok: false, error: `Blueprint customField at index ${i} must be an object.` };
    }
    if (
      typeof field.id !== 'string' ||
      field.id.trim().length === 0 ||
      typeof field.label !== 'string' ||
      typeof field.type !== 'string' ||
      !VALID_FIELD_TYPES.has(field.type)
    ) {
      return { ok: false, error: `Blueprint customField at index ${i} is invalid.` };
    }
    let options: string[] | undefined;
    if (field.options !== undefined) {
      if (
        !Array.isArray(field.options) ||
        !field.options.every((opt) => typeof opt === 'string')
      ) {
        return {
          ok: false,
          error: `Blueprint customField "${field.id}" options must be an array of strings.`,
        };
      }
      options = [...field.options];
    }
    let archived: boolean | undefined;
    if (field.archived !== undefined) {
      if (typeof field.archived !== 'boolean') {
        return {
          ok: false,
          error: `Blueprint customField "${field.id}" archived must be a boolean.`,
        };
      }
      archived = field.archived;
    }
    customFields.push({
      id: field.id,
      label: field.label,
      type: field.type as CustomFieldType,
      ...(options !== undefined ? { options } : {}),
      ...(archived !== undefined ? { archived } : {}),
    });
  }

  if (!isRecord(bp.slaRules)) {
    return { ok: false, error: 'Blueprint slaRules must be an object.' };
  }
  const slaRulesRaw = bp.slaRules;
  if (!Array.isArray(slaRulesRaw.tiers)) {
    return { ok: false, error: 'Blueprint slaRules.tiers must be an array.' };
  }
  const tiers: SlaTier[] = [];
  for (let i = 0; i < slaRulesRaw.tiers.length; i += 1) {
    const tier = slaRulesRaw.tiers[i];
    if (
      !isRecord(tier) ||
      typeof tier.key !== 'string' ||
      tier.key.trim().length === 0 ||
      typeof tier.label !== 'string' ||
      typeof tier.workDays !== 'number' ||
      !Number.isFinite(tier.workDays) ||
      tier.workDays <= 0
    ) {
      return { ok: false, error: `Blueprint slaRules.tiers[${i}] is invalid.` };
    }
    tiers.push({
      key: tier.key,
      label: tier.label,
      workDays: tier.workDays,
    });
  }
  if (typeof slaRulesRaw.defaultTier !== 'string') {
    return { ok: false, error: 'Blueprint slaRules.defaultTier must be a string.' };
  }
  const defaultTier = slaRulesRaw.defaultTier;
  if (tiers.length > 0 && !tiers.some((t) => t.key === defaultTier)) {
    return { ok: false, error: 'Blueprint slaRules.defaultTier must match a defined tier key.' };
  }
  if (
    typeof slaRulesRaw.warningPct !== 'number' ||
    !Number.isFinite(slaRulesRaw.warningPct) ||
    slaRulesRaw.warningPct < 0 ||
    slaRulesRaw.warningPct > 100
  ) {
    return { ok: false, error: 'Blueprint slaRules.warningPct must be between 0 and 100.' };
  }

  const slaRules: SlaRules = {
    tiers,
    defaultTier,
    warningPct: slaRulesRaw.warningPct,
  };

  return {
    ok: true,
    blueprint: {
      format: 'folio-blueprint',
      schemaVersion: 1,
      exportedAt: raw.exportedAt,
      blueprint: {
        name: bp.name,
        ink: bp.ink as InkName,
        iconKey: bp.iconKey,
        traits,
        vocabulary,
        statuses,
        customFields,
        slaRules,
      },
    },
  };
}

export function instantiateBlueprint(file: BlueprintFile, nowIso: string): Tracker {
  const { blueprint } = file;
  return {
    id: generateUuid(),
    name: blueprint.name,
    ink: blueprint.ink,
    icon_key: blueprint.iconKey,
    traits: cloneTraits(blueprint.traits),
    vocabulary: cloneVocabulary(blueprint.vocabulary),
    statuses: cloneStatuses(blueprint.statuses),
    custom_fields: cloneCustomFields(blueprint.customFields),
    sla_rules: cloneSlaRules(blueprint.slaRules),
    next_seq: 1,
    sort_order: 0,
    is_archived: 0,
    deleted_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}
