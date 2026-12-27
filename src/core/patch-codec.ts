import type {
  Item,
  ItemEvent,
  PatchFile,
  PatchWindow,
  PurgedTombstone,
  Subtask,
  Tracker,
} from './types';

export interface PatchState {
  trackers: Tracker[];
  items: Item[];
  subtasks: Subtask[];
  existingEventIds: Set<string>;
  purgedTombstones: PurgedTombstone[];
}

export interface MergePatchResult {
  trackersToUpsert: Tracker[];
  itemsToUpsert: Item[];
  subtasksToUpsert: Subtask[];
  eventsToInsert: ItemEvent[];
  skippedPurged: number;
  codeCollisions: Array<{
    code: string;
    existingItemId: string;
    incomingItemId: string;
  }>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function resolvePatchSinceMs(
  window: PatchWindow,
  lastExportIso: string | null,
  nowMs: number
): number {
  switch (window) {
    case 'all':
      return 0;
    case '7d':
      return Math.max(0, nowMs - 7 * MS_PER_DAY);
    case '30d':
      return Math.max(0, nowMs - 30 * MS_PER_DAY);
    case 'since_last': {
      if (!lastExportIso) return 0;
      const parsed = Date.parse(lastExportIso);
      return Number.isFinite(parsed) ? parsed : 0;
    }
  }
}

function tombstoneKey(entityType: PurgedTombstone['entity_type'], entityId: string): string {
  return `${entityType}:${entityId}`;
}

function isActiveItem(item: Item): boolean {
  return item.deleted_at === null && item.is_archived === 0;
}

interface LwwRecord {
  id: string;
  updated_at: string;
}

function mergeEntities<T extends LwwRecord>(
  entityType: PurgedTombstone['entity_type'],
  localRecords: T[],
  incomingRecords: T[],
  tombstoneByKey: Map<string, number>
): { toUpsert: Map<string, T>; skippedPurgedIds: Set<string>; skippedPurgedCount: number } {
  const effectiveById = new Map<string, T>();
  for (const record of localRecords) {
    effectiveById.set(record.id, record);
  }

  const toUpsert = new Map<string, T>();
  const skippedPurgedIds = new Set<string>();
  let skippedPurgedCount = 0;

  for (const incoming of incomingRecords) {
    const incomingMs = Date.parse(incoming.updated_at);
    if (!Number.isFinite(incomingMs)) {
      continue;
    }

    const purgedAtMs = tombstoneByKey.get(tombstoneKey(entityType, incoming.id));
    if (purgedAtMs !== undefined && purgedAtMs >= incomingMs) {
      skippedPurgedIds.add(incoming.id);
      skippedPurgedCount += 1;
      continue;
    }

    const current = effectiveById.get(incoming.id);
    if (!current) {
      effectiveById.set(incoming.id, incoming);
      toUpsert.set(incoming.id, incoming);
      continue;
    }

    const currentMs = Date.parse(current.updated_at);
    if (!Number.isFinite(currentMs) || incomingMs > currentMs) {
      effectiveById.set(incoming.id, incoming);
      toUpsert.set(incoming.id, incoming);
    }
    // Ties leave the existing/local record untouched (idempotent LWW)
  }

  return { toUpsert, skippedPurgedIds, skippedPurgedCount };
}

export function mergePatch(local: PatchState, incoming: PatchFile): MergePatchResult {
  const tombstoneByKey = new Map<string, number>();
  for (const tomb of local.purgedTombstones) {
    const key = tombstoneKey(tomb.entity_type, tomb.entity_id);
    const prev = tombstoneByKey.get(key);
    if (prev === undefined || tomb.deleted_at_ms > prev) {
      tombstoneByKey.set(key, tomb.deleted_at_ms);
    }
  }

  const trackerMerge = mergeEntities('tracker', local.trackers, incoming.trackers, tombstoneByKey);
  const itemMerge = mergeEntities('item', local.items, incoming.items, tombstoneByKey);
  const subtaskMerge = mergeEntities('subtask', local.subtasks, incoming.subtasks, tombstoneByKey);

  const localItemsById = new Map<string, Item>();
  for (const item of local.items) {
    localItemsById.set(item.id, item);
  }

  // Detect offline control code collisions across active items with distinct UUIDs
  const codeCollisions: MergePatchResult['codeCollisions'] = [];
  const activeIdByCode = new Map<string, string>();

  for (const localItem of local.items) {
    const finalItem = itemMerge.toUpsert.get(localItem.id) ?? localItem;
    if (!isActiveItem(finalItem)) continue;
    const codeKey = finalItem.code.trim();
    if (codeKey.length === 0) continue;
    if (!activeIdByCode.has(codeKey)) {
      activeIdByCode.set(codeKey, finalItem.id);
    }
  }

  const itemsToUpsert = Array.from(itemMerge.toUpsert.values());
  for (const incomingItem of itemsToUpsert) {
    if (!isActiveItem(incomingItem)) continue;
    const codeKey = incomingItem.code.trim();
    if (codeKey.length === 0) continue;
    const existingItemId = activeIdByCode.get(codeKey);
    if (existingItemId !== undefined && existingItemId !== incomingItem.id) {
      codeCollisions.push({
        code: incomingItem.code,
        existingItemId,
        incomingItemId: incomingItem.id,
      });
    } else if (existingItemId === undefined) {
      activeIdByCode.set(codeKey, incomingItem.id);
    }
  }

  // Append-only, deduplicated events; skip orphaned events for purged items
  const seenEventIds = new Set<string>(local.existingEventIds);
  const eventsToInsert: ItemEvent[] = [];

  for (const ev of incoming.itemEvents) {
    if (seenEventIds.has(ev.id)) continue;

    const itemExistsLocally = localItemsById.has(ev.item_id);
    const itemWillUpsert = itemMerge.toUpsert.has(ev.item_id);
    const itemWasSkippedPurged = itemMerge.skippedPurgedIds.has(ev.item_id);
    const itemHasPurgedTombstone = tombstoneByKey.has(tombstoneKey('item', ev.item_id));

    if (!itemExistsLocally && !itemWillUpsert && (itemWasSkippedPurged || itemHasPurgedTombstone)) {
      continue;
    }

    seenEventIds.add(ev.id);
    eventsToInsert.push(ev);
  }

  return {
    trackersToUpsert: Array.from(trackerMerge.toUpsert.values()),
    itemsToUpsert,
    subtasksToUpsert: Array.from(subtaskMerge.toUpsert.values()),
    eventsToInsert,
    skippedPurged:
      trackerMerge.skippedPurgedCount +
      itemMerge.skippedPurgedCount +
      subtaskMerge.skippedPurgedCount,
    codeCollisions,
  };
}
