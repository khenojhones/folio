import { describe, expect, it } from 'vitest';
import { classifyBriefing } from './briefing-classifier';
import { createTrackerFromPreset } from './presets';
import type { Item, Tracker } from './types';

const NOW_ISO = '2026-12-27T12:00:00+08:00';
const NOW_MS = Date.parse(NOW_ISO);
const DAY_MS = 86_400_000;

function makeItem(overrides: Partial<Item> & Pick<Item, 'id' | 'tracker_id' | 'status_id'>): Item {
  return {
    code: overrides.id.toUpperCase(),
    title: `Item ${overrides.id}`,
    priority: null,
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
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    ...overrides,
  };
}

describe('classifyBriefing', () => {
  const office: Tracker = {
    ...createTrackerFromPreset('office_sla', 'Permits', 'terracotta', NOW_ISO),
    id: 'trk_office',
  };
  const logbook: Tracker = {
    ...createTrackerFromPreset('logbook', 'Mail Log', 'pine', NOW_ISO),
    id: 'trk_log',
  };
  const archivedTracker: Tracker = {
    ...createTrackerFromPreset('personal', 'Old', 'prussian', NOW_ISO),
    id: 'trk_arch',
    is_archived: 1,
  };
  const deletedTracker: Tracker = {
    ...createTrackerFromPreset('personal', 'Deleted', 'prussian', NOW_ISO),
    id: 'trk_del',
    deleted_at: NOW_MS - 1000,
  };

  const trackersById: Record<string, Tracker> = {
    [office.id]: office,
    [logbook.id]: logbook,
    [archivedTracker.id]: archivedTracker,
    [deletedTracker.id]: deletedTracker,
  };

  it('excludes deleted, archived, missing-tracker, archived-tracker, and deleted-tracker items', () => {
    const items: Item[] = [
      makeItem({ id: 'i_deleted', tracker_id: office.id, status_id: 'review', deleted_at: NOW_MS - 100 }),
      makeItem({ id: 'i_archived', tracker_id: office.id, status_id: 'review', is_archived: 1 }),
      makeItem({ id: 'i_missing_trk', tracker_id: 'nope', status_id: 'review' }),
      makeItem({ id: 'i_arch_trk', tracker_id: archivedTracker.id, status_id: 'doing' }),
      makeItem({ id: 'i_del_trk', tracker_id: deletedTracker.id, status_id: 'doing' }),
    ];

    const buckets = classifyBriefing(items, trackersById, {}, NOW_MS);
    expect(buckets).toEqual({
      overdue: [],
      dueSoon: [],
      active: [],
      paused: [],
      recentlyCompleted: [],
    });
  });

  it('routes breach, warn, paused, active, backlog, and recentlyCompleted accurately', () => {
    const recentIso = new Date(NOW_MS - 6 * DAY_MS).toISOString();
    const staleIso = new Date(NOW_MS - 8 * DAY_MS).toISOString();

    const items: Item[] = [
      makeItem({ id: 'overdue_active', tracker_id: office.id, status_id: 'review' }),
      makeItem({ id: 'overdue_backlog', tracker_id: office.id, status_id: 'received' }),
      makeItem({ id: 'due_soon', tracker_id: office.id, status_id: 'for_signature' }),
      makeItem({ id: 'paused_cat', tracker_id: office.id, status_id: 'waiting' }),
      makeItem({ id: 'paused_sla', tracker_id: office.id, status_id: 'review' }),
      makeItem({ id: 'paused_ts', tracker_id: office.id, status_id: 'review', sla_paused_at: NOW_ISO }),
      makeItem({ id: 'active_item', tracker_id: office.id, status_id: 'review' }),
      makeItem({ id: 'backlog_hidden', tracker_id: office.id, status_id: 'received' }),
      makeItem({ id: 'done_recent', tracker_id: office.id, status_id: 'released', sla_completed_at: recentIso }),
      makeItem({ id: 'done_stale', tracker_id: office.id, status_id: 'released', sla_completed_at: staleIso }),
      makeItem({ id: 'done_recent_upd', tracker_id: office.id, status_id: 'released', updated_at: recentIso }),
    ];

    const slaByItemId = {
      overdue_active: { state: 'breach' },
      overdue_backlog: { state: 'breach' },
      due_soon: { state: 'warn' },
      paused_sla: { state: 'paused' },
      active_item: { state: 'ok' },
      backlog_hidden: { state: 'ok' },
      done_recent: { state: 'breach' }, // done wins over stale breach
    };

    const buckets = classifyBriefing(items, trackersById, slaByItemId, NOW_MS);
    expect(buckets.overdue.map((i) => i.id)).toEqual(['overdue_active', 'overdue_backlog']);
    expect(buckets.dueSoon.map((i) => i.id)).toEqual(['due_soon']);
    expect(buckets.paused.map((i) => i.id)).toEqual(['paused_cat', 'paused_sla', 'paused_ts']);
    expect(buckets.active.map((i) => i.id)).toEqual(['active_item']);
    expect(buckets.recentlyCompleted.map((i) => i.id)).toEqual(['done_recent', 'done_recent_upd']);
  });

  it('includes logbook (pipeline=false) items ONLY when SLA state is breach or warn and not done', () => {
    const items: Item[] = [
      makeItem({ id: 'log_ok', tracker_id: logbook.id, status_id: 'logged' }),
      makeItem({ id: 'log_paused', tracker_id: logbook.id, status_id: 'logged', sla_paused_at: NOW_ISO }),
      makeItem({ id: 'log_done_recent', tracker_id: logbook.id, status_id: 'archived', updated_at: NOW_ISO }),
      makeItem({ id: 'log_done_breach', tracker_id: logbook.id, status_id: 'archived', updated_at: NOW_ISO }),
      makeItem({ id: 'log_warn', tracker_id: logbook.id, status_id: 'logged' }),
      makeItem({ id: 'log_breach', tracker_id: logbook.id, status_id: 'logged' }),
    ];

    const slaByItemId = {
      log_ok: { state: 'ok' },
      log_paused: { state: 'paused' },
      log_done_breach: { state: 'breach' },
      log_warn: { state: 'warn' },
      log_breach: { state: 'breach' },
    };

    const buckets = classifyBriefing(items, trackersById, slaByItemId, NOW_MS);
    expect(buckets.overdue.map((i) => i.id)).toEqual(['log_breach']);
    expect(buckets.dueSoon.map((i) => i.id)).toEqual(['log_warn']);
    expect(buckets.active).toEqual([]);
    expect(buckets.paused).toEqual([]);
    expect(buckets.recentlyCompleted).toEqual([]);
  });
});
