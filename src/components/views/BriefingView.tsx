import { useMemo, useState } from 'react';
import { classifyBriefing } from '../../core/briefing-classifier';
import { nowIsoInTz } from '../../core/datetime';
import { INKS } from '../../core/presets';
import { evaluateItemSla, type SlaSnapshot } from '../../core/sla-engine';
import type { Item, Tracker } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { SlaPill } from '../shared/SlaPill';
import { StatusPill } from '../shared/StatusPill';
import { SubitemBadge } from '../shared/SubitemBadge';

const NONE_SLA: SlaSnapshot = {
  state: 'none',
  label: '',
  pct: 0,
  remainingWorkMs: 0,
  dueAtIso: null,
};

interface BriefingSectionProps {
  title: string;
  items: Item[];
  accentColor?: string;
  trackersById: Record<string, Tracker>;
  slaByItemId: Record<string, SlaSnapshot>;
  subtasksByItemId: Record<string, Array<{ done: number; deleted_at: number | null }>>;
  theme: 'light' | 'dark';
  showContextNote?: boolean;
  onSelect: (itemId: string) => void;
}

function BriefingSection({
  title,
  items,
  accentColor,
  trackersById,
  slaByItemId,
  subtasksByItemId,
  theme,
  showContextNote = false,
  onSelect,
}: BriefingSectionProps) {
  if (items.length === 0) return null;

  return (
    <section className="flex flex-col">
      <div className="h-[30px] px-3.5 bg-[var(--bg-subtle)] border-y border-[var(--border-subtle)] flex items-center gap-2 sticky top-0 z-[var(--z-sticky)]">
        {accentColor && (
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          />
        )}
        <h2
          className="text-[10.5px] leading-[16px] font-semibold uppercase tracking-[0.055em]"
          style={{ color: accentColor ?? 'var(--ink-tertiary)' }}
        >
          {title}
        </h2>
        <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)]">
          {items.length}
        </span>
      </div>

      <div className="divide-y divide-[var(--border-subtle)]">
        {items.map((item) => {
          const tracker = trackersById[item.tracker_id];
          if (!tracker) return null;
          const inkDef = INKS.find((i) => i.key === tracker.ink) ?? INKS[0];
          const pipColor = theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
          const status = tracker.statuses.find((s) => s.id === item.status_id);
          const sla = slaByItemId[item.id] ?? NONE_SLA;
          const subtasks = (subtasksByItemId[item.id] ?? []).filter((s) => s.deleted_at === null);
          const doneCount = subtasks.filter((s) => s.done === 1).length;
          const note = item.last_context_note.trim();

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              style={
                sla.state === 'breach' && status?.category !== 'done'
                  ? { boxShadow: 'inset 2.5px 0 0 var(--sla-breach-fg)' }
                  : undefined
              }
              className="w-full px-3.5 py-2 text-left bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-colors duration-[110ms] flex items-center gap-3 cursor-pointer"
            >
              <span
                className="w-[7px] h-[7px] rounded-full shrink-0"
                style={{ backgroundColor: pipColor }}
                title={tracker.name}
                aria-hidden="true"
              />

              {tracker.traits.physical && item.code && (
                <span className="font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink-tertiary)] shrink-0 w-[68px]">
                  {item.code}
                </span>
              )}

              <div className="flex-1 min-w-0">
                <div className="text-[13px] leading-[18px] font-medium tracking-[-0.008em] text-[var(--ink-primary)] truncate">
                  {item.title}
                </div>
                {(showContextNote || note.length > 0) && note.length > 0 && (
                  <div className="text-[12px] leading-[17px] text-[var(--ink-secondary)] truncate mt-0.5">
                    {note}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-[var(--ink-tertiary)] max-[720px]:hidden">
                  {tracker.name}
                </span>

                {tracker.traits.hierarchy && subtasks.length > 0 && (
                  <SubitemBadge done={doneCount} total={subtasks.length} />
                )}

                {tracker.traits.metrics && item.points !== null && (
                  <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-secondary)] px-1.5 py-0.5 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                    {item.points} pts
                  </span>
                )}

                {tracker.traits.pipeline && status && <StatusPill status={status} />}

                {tracker.traits.sla && sla.state !== 'none' && <SlaPill snapshot={sla} />}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function BriefingView() {
  const { items, trackers, subtasksByItemId, settings, setSelectedItemId } = useFolio();
  const [trackerFilter, setTrackerFilter] = useState<string | null>(null);
  const [completedExpanded, setCompletedExpanded] = useState(false);

  const trackersById = useMemo(() => {
    const map: Record<string, Tracker> = {};
    for (const t of trackers) {
      map[t.id] = t;
    }
    return map;
  }, [trackers]);

  const nowDate = useMemo(() => new Date(), [items, trackers, settings.calendar_config]);
  const nowIso = useMemo(
    () => nowIsoInTz(settings.calendar_config.iana_timezone, nowDate),
    [settings.calendar_config.iana_timezone, nowDate]
  );

  const slaByItemId = useMemo(() => {
    const map: Record<string, SlaSnapshot> = {};
    for (const item of items) {
      const tracker = trackersById[item.tracker_id];
      if (!tracker || !tracker.traits.sla) {
        map[item.id] = NONE_SLA;
        continue;
      }
      map[item.id] = evaluateItemSla(item, tracker.sla_rules, settings.calendar_config, nowIso);
    }
    return map;
  }, [items, trackersById, settings.calendar_config, nowIso]);

  const allBuckets = useMemo(
    () => classifyBriefing(items, trackersById, slaByItemId, nowDate.getTime()),
    [items, trackersById, slaByItemId, nowDate]
  );

  const filteredItems = useMemo(() => {
    if (!trackerFilter) return items;
    return items.filter((item) => item.tracker_id === trackerFilter);
  }, [items, trackerFilter]);

  const buckets = useMemo(
    () => classifyBriefing(filteredItems, trackersById, slaByItemId, nowDate.getTime()),
    [filteredItems, trackersById, slaByItemId, nowDate]
  );

  const countsByTracker = useMemo(() => {
    const counts: Record<string, number> = {};
    const activeAll = [
      ...allBuckets.overdue,
      ...allBuckets.dueSoon,
      ...allBuckets.active,
      ...allBuckets.paused,
    ];
    for (const item of activeAll) {
      counts[item.tracker_id] = (counts[item.tracker_id] ?? 0) + 1;
    }
    return counts;
  }, [allBuckets]);

  const totalActiveInFilter =
    buckets.overdue.length +
    buckets.dueSoon.length +
    buckets.active.length +
    buckets.paused.length;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)]">
      {/* Cross-tracker filter chips */}
      <div className="min-h-[38px] px-3.5 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1.5 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => setTrackerFilter(null)}
          className={[
            'h-[24px] px-2.5 rounded-full text-[11.5px] font-medium border whitespace-nowrap transition-colors duration-[110ms] cursor-pointer',
            trackerFilter === null
              ? 'bg-[var(--ink-primary)] border-[var(--ink-primary)] text-[var(--ink-inverse)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
          ].join(' ')}
        >
          All Trackers
        </button>

        {trackers.map((tracker) => {
          const inkDef = INKS.find((i) => i.key === tracker.ink) ?? INKS[0];
          const pipColor = settings.theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
          const active = trackerFilter === tracker.id;
          const count = countsByTracker[tracker.id] ?? 0;
          return (
            <button
              key={tracker.id}
              type="button"
              onClick={() => setTrackerFilter(active ? null : tracker.id)}
              className={[
                'h-[24px] px-2.5 rounded-full text-[11.5px] font-medium border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors duration-[110ms] cursor-pointer',
                active
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
              ].join(' ')}
            >
              <span
                className="w-[7px] h-[7px] rounded-full shrink-0"
                style={{ backgroundColor: pipColor }}
                aria-hidden="true"
              />
              <span>{tracker.name}</span>
              <span className="font-mono text-[10.5px] tabular-nums opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable briefing body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {totalActiveInFilter === 0 ? (
          <div className="py-16 px-6 flex flex-col items-center justify-center text-center">
            <div className="w-10 h-10 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center justify-center text-[var(--ink-tertiary)] mb-3">
              <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3.5 8.5L6.5 11.5L12.5 4.5"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h2 className="text-[14px] font-semibold text-[var(--ink-primary)] tracking-[-0.015em]">
              All clear for today
            </h2>
            <p className="text-[12.5px] text-[var(--ink-tertiary)] mt-1 max-w-[340px]">
              Nothing overdue, expiring soon, or actively in flight. Capture a new item above when work arrives.
            </p>
          </div>
        ) : (
          <div className="flex flex-col">
            <BriefingSection
              title="Overdue / Breached"
              items={buckets.overdue}
              accentColor="var(--sla-breach-fg)"
              trackersById={trackersById}
              slaByItemId={slaByItemId}
              subtasksByItemId={subtasksByItemId}
              theme={settings.theme}
              onSelect={setSelectedItemId}
            />
            <BriefingSection
              title="Due Today / Expiring Soon"
              items={buckets.dueSoon}
              accentColor="var(--sla-warn-fg)"
              trackersById={trackersById}
              slaByItemId={slaByItemId}
              subtasksByItemId={subtasksByItemId}
              theme={settings.theme}
              onSelect={setSelectedItemId}
            />
            <BriefingSection
              title="In Progress / Active"
              items={buckets.active}
              trackersById={trackersById}
              slaByItemId={slaByItemId}
              subtasksByItemId={subtasksByItemId}
              theme={settings.theme}
              showContextNote
              onSelect={setSelectedItemId}
            />
            <BriefingSection
              title="Paused / Waiting"
              items={buckets.paused}
              accentColor="var(--sla-paused-fg)"
              trackersById={trackersById}
              slaByItemId={slaByItemId}
              subtasksByItemId={subtasksByItemId}
              theme={settings.theme}
              onSelect={setSelectedItemId}
            />
          </div>
        )}

        {/* Collapsible Recently Completed */}
        {buckets.recentlyCompleted.length > 0 && (
          <section className="border-t border-[var(--border-subtle)] mt-2">
            <button
              type="button"
              aria-expanded={completedExpanded}
              onClick={() => setCompletedExpanded((prev) => !prev)}
              className="w-full h-[34px] px-3.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] flex items-center gap-2 text-left transition-colors duration-[110ms] cursor-pointer"
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className={[
                  'text-[var(--ink-tertiary)] transition-transform duration-[160ms]',
                  completedExpanded ? 'rotate-90' : '',
                ].join(' ')}
              >
                <path
                  d="M6 4L10 8L6 12"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                Recently Completed
              </span>
              <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)]">
                {buckets.recentlyCompleted.length}
              </span>
            </button>

            {completedExpanded && (
              <div className="divide-y divide-[var(--border-subtle)]">
                {buckets.recentlyCompleted.map((item) => {
                  const tracker = trackersById[item.tracker_id];
                  if (!tracker) return null;
                  const status = tracker.statuses.find((s) => s.id === item.status_id);
                  const sla = slaByItemId[item.id] ?? NONE_SLA;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedItemId(item.id)}
                      className="w-full px-3.5 py-2 text-left bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-colors duration-[110ms] flex items-center gap-3 cursor-pointer opacity-80 hover:opacity-100"
                    >
                      {tracker.traits.physical && item.code && (
                        <span className="font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink-tertiary)] shrink-0 w-[68px]">
                          {item.code}
                        </span>
                      )}
                      <span className="flex-1 min-w-0 text-[13px] font-medium text-[var(--ink-secondary)] line-through decoration-[var(--border-strong)] truncate">
                        {item.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-[var(--ink-tertiary)] max-[720px]:hidden">
                          {tracker.name}
                        </span>
                        {tracker.traits.pipeline && status && <StatusPill status={status} />}
                        {tracker.traits.sla && sla.state !== 'none' && <SlaPill snapshot={sla} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
