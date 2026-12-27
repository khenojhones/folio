import type { Item, Tracker } from './types';

export interface BriefingBuckets {
  overdue: Item[];
  dueSoon: Item[];
  active: Item[];
  paused: Item[];
  recentlyCompleted: Item[];
}

const SEVEN_DAYS_MS = 7 * 86_400_000;

export function classifyBriefing(
  items: Item[],
  trackersById: Record<string, Tracker>,
  slaByItemId: Record<string, { state: string }>,
  nowMs: number
): BriefingBuckets {
  const buckets: BriefingBuckets = {
    overdue: [],
    dueSoon: [],
    active: [],
    paused: [],
    recentlyCompleted: [],
  };

  for (const item of items) {
    if (item.deleted_at !== null || item.is_archived === 1) {
      continue;
    }

    const tracker = trackersById[item.tracker_id];
    if (!tracker || tracker.deleted_at !== null || tracker.is_archived === 1) {
      continue;
    }

    const status = tracker.statuses.find((s) => s.id === item.status_id);
    const category = status?.category;
    const slaState = slaByItemId[item.id]?.state ?? 'none';

    if (!tracker.traits.pipeline) {
      if (category !== 'done' && slaState === 'breach') {
        buckets.overdue.push(item);
      } else if (category !== 'done' && slaState === 'warn') {
        buckets.dueSoon.push(item);
      }
      continue;
    }

    if (category === 'done') {
      const doneMs = Date.parse(item.sla_completed_at ?? item.updated_at);
      if (!Number.isNaN(doneMs) && nowMs - doneMs <= SEVEN_DAYS_MS) {
        buckets.recentlyCompleted.push(item);
      }
      continue;
    }

    if (slaState === 'breach') {
      buckets.overdue.push(item);
      continue;
    }

    if (slaState === 'warn') {
      buckets.dueSoon.push(item);
      continue;
    }

    if (category === 'paused' || slaState === 'paused' || item.sla_paused_at !== null) {
      buckets.paused.push(item);
      continue;
    }

    if (category === 'backlog') {
      continue;
    }

    if (category === 'active') {
      buckets.active.push(item);
    }
  }

  return buckets;
}
