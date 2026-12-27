import { describe, expect, it } from 'vitest';
import {
  mergePatch,
  resolvePatchSinceMs,
  type PatchState,
} from './patch-codec';
import type {
  Item,
  ItemEvent,
  PatchFile,
  PurgedTombstone,
  Subtask,
  Tracker,
} from './types';

function makeTracker(overrides: Partial<Tracker> = {}): Tracker {
  return {
    id: 'trk-1',
    name: 'Permits',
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
      statusLabel: 'Stage',
      placeholder: 'Log item...',
      secondaryLabel: 'Applicant',
      codePrefix: 'D1',
    },
    statuses: [
      { id: 'received', label: 'Received', color: '#57534c', category: 'backlog' },
      { id: 'released', label: 'Released', color: '#0e7449', category: 'done' },
    ],
    custom_fields: [],
    sla_rules: {
      tiers: [{ key: '3d', label: 'Simple (3d)', workDays: 3 }],
      defaultTier: '3d',
      warningPct: 20,
    },
    next_seq: 1,
    sort_order: 0,
    is_archived: 0,
    deleted_at: null,
    created_at: '2026-12-20T08:00:00+08:00',
    updated_at: '2026-12-20T08:00:00+08:00',
    ...overrides,
  };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    tracker_id: 'trk-1',
    code: 'REQ-001',
    title: 'Original Title',
    status_id: 'received',
    priority: null,
    last_context_note: '',
    custom_values: {},
    searchable_values_text: '',
    points: null,
    sla_tier: '3d',
    sla_started_at: null,
    sla_due_at: null,
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: '2026-12-20T08:00:00+08:00',
    updated_at: '2026-12-20T08:00:00+08:00',
    ...overrides,
  };
}

function makeSubtask(overrides: Partial<Subtask> = {}): Subtask {
  return {
    id: 'sub-1',
    item_id: 'item-1',
    text: 'Verify ID',
    done: 0,
    sort_order: 0,
    deleted_at: null,
    updated_at: '2026-12-20T08:00:00+08:00',
    ...overrides,
  };
}

function makeEvent(overrides: Partial<ItemEvent> = {}): ItemEvent {
  return {
    id: 'ev-1',
    item_id: 'item-1',
    tracker_id: 'trk-1',
    event_type: 'created',
    message: 'Created item',
    actor_name: 'Maria S.',
    payload_json: null,
    created_at: '2026-12-20T08:00:00+08:00',
    ...overrides,
  };
}

function makePatch(overrides: Partial<PatchFile> = {}): PatchFile {
  return {
    format: 'folio-patch',
    schemaVersion: 1,
    exportedAt: '2026-12-27T12:00:00+08:00',
    sinceCursor: 0,
    trackers: [],
    items: [],
    subtasks: [],
    itemEvents: [],
    ...overrides,
  };
}

function emptyState(overrides: Partial<PatchState> = {}): PatchState {
  return {
    trackers: [],
    items: [],
    subtasks: [],
    existingEventIds: new Set(),
    purgedTombstones: [],
    ...overrides,
  };
}

describe('resolvePatchSinceMs', () => {
  const nowMs = Date.parse('2026-12-27T12:00:00Z');
  const dayMs = 24 * 60 * 60 * 1000;

  it('resolves all, 7d, 30d, and since_last windows accurately', () => {
    expect(resolvePatchSinceMs('all', '2026-12-25T00:00:00+08:00', nowMs)).toBe(0);
    expect(resolvePatchSinceMs('7d', null, nowMs)).toBe(nowMs - 7 * dayMs);
    expect(resolvePatchSinceMs('30d', null, nowMs)).toBe(nowMs - 30 * dayMs);

    const lastExport = '2026-12-27T08:00:00+08:00';
    expect(resolvePatchSinceMs('since_last', lastExport, nowMs)).toBe(Date.parse(lastExport));
    expect(resolvePatchSinceMs('since_last', null, nowMs)).toBe(0);
    expect(resolvePatchSinceMs('since_last', 'not-a-date', nowMs)).toBe(0);
  });
});

describe('mergePatch', () => {
  it('applies LWW by parsed epoch ms across mixed timezone offsets', () => {
    // Local: 2026-12-27T09:00:00+08:00 === 2026-12-27T01:00:00Z
    const localItem = makeItem({
      id: 'item-tz',
      title: 'Local Manila',
      updated_at: '2026-12-27T09:00:00+08:00',
    });
    // Incoming: 2026-12-26T20:30:00-05:00 === 2026-12-27T01:30:00Z (30 min NEWER!)
    const incomingNewer = makeItem({
      id: 'item-tz',
      title: 'Incoming New York (actually newer)',
      updated_at: '2026-12-26T20:30:00-05:00',
    });

    const res = mergePatch(emptyState({ items: [localItem] }), makePatch({ items: [incomingNewer] }));
    expect(res.itemsToUpsert).toEqual([incomingNewer]);

    // Tie at exact same instant with different offsets leaves local untouched (idempotent)
    const tieIncoming = makeItem({
      id: 'item-tz',
      title: 'Incoming Tie',
      updated_at: '2026-12-27T01:00:00Z',
    });
    const tieRes = mergePatch(emptyState({ items: [localItem] }), makePatch({ items: [tieIncoming] }));
    expect(tieRes.itemsToUpsert).toEqual([]);
  });

  it('lets a strictly newer Trash restore beat an older soft-delete tombstone', () => {
    const deletedAtMs = Date.parse('2026-12-27T10:00:00+08:00');
    const localDeleted = makeItem({
      id: 'item-restore',
      deleted_at: deletedAtMs,
      updated_at: '2026-12-27T10:00:00+08:00',
    });
    const incomingRestored = makeItem({
      id: 'item-restore',
      deleted_at: null,
      title: 'Restored Item',
      updated_at: '2026-12-27T10:05:00+08:00',
    });

    const res = mergePatch(
      emptyState({ items: [localDeleted] }),
      makePatch({ items: [incomingRestored] })
    );
    expect(res.itemsToUpsert).toEqual([incomingRestored]);
  });

  it('prevents an older active item from resurrecting a newer soft-delete tombstone', () => {
    const localDeleted = makeItem({
      id: 'item-del',
      deleted_at: Date.parse('2026-12-27T12:00:00+08:00'),
      updated_at: '2026-12-27T12:00:00+08:00',
    });
    const incomingOlderActive = makeItem({
      id: 'item-del',
      deleted_at: null,
      title: 'Stale Active Edit',
      updated_at: '2026-12-27T11:59:00+08:00',
    });

    const res = mergePatch(
      emptyState({ items: [localDeleted] }),
      makePatch({ items: [incomingOlderActive] })
    );
    expect(res.itemsToUpsert).toEqual([]);
  });

  it('skips purged entities whose purged tombstone deleted_at_ms >= incoming updated_at (Review Focus #2)', () => {
    const purgeMs = Date.parse('2026-12-27T10:00:00+08:00');
    const tombstones: PurgedTombstone[] = [
      { entity_type: 'tracker', entity_id: 'trk-purged', deleted_at_ms: purgeMs },
      { entity_type: 'item', entity_id: 'item-purged', deleted_at_ms: purgeMs },
      { entity_type: 'subtask', entity_id: 'sub-purged', deleted_at_ms: purgeMs },
    ];

    const res = mergePatch(
      emptyState({ purgedTombstones: tombstones }),
      makePatch({
        trackers: [
          makeTracker({ id: 'trk-purged', updated_at: '2026-12-27T09:59:59+08:00' }),
          makeTracker({ id: 'trk-fresh', updated_at: '2026-12-27T09:00:00+08:00' }),
        ],
        items: [
          // Equal timestamp to purgeMs must also be skipped
          makeItem({ id: 'item-purged', updated_at: '2026-12-27T10:00:00+08:00' }),
          makeItem({ id: 'item-fresh', updated_at: '2026-12-27T09:00:00+08:00' }),
        ],
        subtasks: [
          makeSubtask({ id: 'sub-purged', item_id: 'item-purged', updated_at: '2026-12-27T08:00:00+08:00' }),
          makeSubtask({ id: 'sub-fresh', item_id: 'item-fresh', updated_at: '2026-12-27T09:00:00+08:00' }),
        ],
        itemEvents: [
          makeEvent({ id: 'ev-purged', item_id: 'item-purged' }),
          makeEvent({ id: 'ev-fresh', item_id: 'item-fresh' }),
        ],
      })
    );

    expect(res.skippedPurged).toBe(3);
    expect(res.trackersToUpsert.map((t) => t.id)).toEqual(['trk-fresh']);
    expect(res.itemsToUpsert.map((i) => i.id)).toEqual(['item-fresh']);
    expect(res.subtasksToUpsert.map((s) => s.id)).toEqual(['sub-fresh']);
    expect(res.eventsToInsert.map((e) => e.id)).toEqual(['ev-fresh']);

    // Strictly newer record than purged tombstone is allowed through
    const newerRes = mergePatch(
      emptyState({ purgedTombstones: tombstones }),
      makePatch({
        items: [makeItem({ id: 'item-purged', updated_at: '2026-12-27T10:00:01+08:00' })],
        itemEvents: [makeEvent({ id: 'ev-reborn', item_id: 'item-purged' })],
      })
    );
    expect(newerRes.skippedPurged).toBe(0);
    expect(newerRes.itemsToUpsert.map((i) => i.id)).toEqual(['item-purged']);
    expect(newerRes.eventsToInsert.map((e) => e.id)).toEqual(['ev-reborn']);
  });

  it('deduplicates append-only itemEvents against local and intra-patch IDs', () => {
    const res = mergePatch(
      emptyState({
        items: [makeItem({ id: 'item-1' })],
        existingEventIds: new Set(['ev-existing']),
      }),
      makePatch({
        itemEvents: [
          makeEvent({ id: 'ev-existing', message: 'already have it' }),
          makeEvent({ id: 'ev-new-1', message: 'first copy' }),
          makeEvent({ id: 'ev-new-1', message: 'duplicate in patch' }),
          makeEvent({ id: 'ev-new-2', message: 'second event' }),
        ],
      })
    );

    expect(res.eventsToInsert.map((e) => e.id)).toEqual(['ev-new-1', 'ev-new-2']);
    expect(res.eventsToInsert[0].message).toBe('first copy');
  });

  it('keeps both items and reports codeCollisions for offline duplicate codes across different UUIDs', () => {
    const localItem = makeItem({
      id: 'uuid-local-a',
      code: 'REQ-010',
      title: 'Desk A Doc',
      updated_at: '2026-12-27T08:00:00+08:00',
    });
    const localDeleted = makeItem({
      id: 'uuid-local-del',
      code: 'REQ-020',
      deleted_at: Date.parse('2026-12-27T08:00:00+08:00'),
    });

    const incomingCollisionLocal = makeItem({
      id: 'uuid-incoming-b',
      code: 'REQ-010',
      title: 'Desk B Doc',
      updated_at: '2026-12-27T09:00:00+08:00',
    });
    const incomingSameUuidUpdate = makeItem({
      id: 'uuid-local-a',
      code: 'REQ-010',
      title: 'Desk A Doc Updated',
      updated_at: '2026-12-27T09:30:00+08:00',
    });
    const incomingNoCollisionWithDeleted = makeItem({
      id: 'uuid-incoming-c',
      code: 'REQ-020',
      title: 'Reused After Delete',
      updated_at: '2026-12-27T09:00:00+08:00',
    });
    const incomingPair1 = makeItem({
      id: 'uuid-pair-1',
      code: 'REQ-030',
      updated_at: '2026-12-27T09:00:00+08:00',
    });
    const incomingPair2 = makeItem({
      id: 'uuid-pair-2',
      code: 'REQ-030',
      updated_at: '2026-12-27T09:01:00+08:00',
    });
    const incomingEmptyCode1 = makeItem({ id: 'uuid-empty-1', code: '' });
    const incomingEmptyCode2 = makeItem({ id: 'uuid-empty-2', code: '   ' });

    const res = mergePatch(
      emptyState({ items: [localItem, localDeleted] }),
      makePatch({
        items: [
          incomingCollisionLocal,
          incomingSameUuidUpdate,
          incomingNoCollisionWithDeleted,
          incomingPair1,
          incomingPair2,
          incomingEmptyCode1,
          incomingEmptyCode2,
        ],
      })
    );

    expect(res.itemsToUpsert).toHaveLength(7);
    expect(res.codeCollisions).toEqual([
      {
        code: 'REQ-010',
        existingItemId: 'uuid-local-a',
        incomingItemId: 'uuid-incoming-b',
      },
      {
        code: 'REQ-030',
        existingItemId: 'uuid-pair-1',
        incomingItemId: 'uuid-pair-2',
      },
    ]);
  });

  it('merges trackers and subtasks with LWW and handles duplicate incoming item UUIDs', () => {
    const localTracker = makeTracker({
      id: 'trk-1',
      name: 'Old Name',
      updated_at: '2026-12-27T08:00:00+08:00',
    });
    const olderTracker = makeTracker({
      id: 'trk-1',
      name: 'Stale',
      updated_at: '2026-12-27T07:00:00+08:00',
    });
    const localSubtask = makeSubtask({
      id: 'sub-1',
      done: 0,
      updated_at: '2026-12-27T08:00:00+08:00',
    });
    const newerSubtask = makeSubtask({
      id: 'sub-1',
      done: 1,
      updated_at: '2026-12-27T09:00:00+08:00',
    });
    const dupV1 = makeItem({
      id: 'item-dup',
      title: 'v1',
      updated_at: '2026-12-27T08:00:00+08:00',
    });
    const dupV2 = makeItem({
      id: 'item-dup',
      title: 'v2',
      updated_at: '2026-12-27T09:00:00+08:00',
    });

    const res = mergePatch(
      emptyState({ trackers: [localTracker], subtasks: [localSubtask] }),
      makePatch({
        trackers: [olderTracker],
        subtasks: [newerSubtask],
        items: [dupV1, dupV2],
      })
    );

    expect(res.trackersToUpsert).toEqual([]);
    expect(res.subtasksToUpsert).toEqual([newerSubtask]);
    expect(res.itemsToUpsert).toEqual([dupV2]);
  });
});
