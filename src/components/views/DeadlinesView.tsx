import { useMemo } from 'react';
import { formatDisplayTimestamp, nowIsoInTz } from '../../core/datetime';
import { evaluateItemSla, type SlaSnapshot } from '../../core/sla-engine';
import type { Item, Tracker } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { SlaPill } from '../shared/SlaPill';
import { StatusPill } from '../shared/StatusPill';

interface DeadlineGroupProps {
  title: string;
  items: Item[];
  slaByItemId: Record<string, SlaSnapshot>;
  tracker: Tracker;
  timezone: string;
  toneClass?: string;
  rowTintClass?: string;
  onSelect: (id: string) => void;
}

function DeadlineGroup({
  title,
  items,
  slaByItemId,
  tracker,
  timezone,
  toneClass = 'text-[var(--ink-tertiary)]',
  rowTintClass = 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]',
  onSelect,
}: DeadlineGroupProps) {
  if (items.length === 0) return null;

  return (
    <section className="flex flex-col">
      <div className="h-[30px] px-3.5 bg-[var(--bg-subtle)] border-y border-[var(--border-subtle)] flex items-center gap-2 sticky top-0 z-[var(--z-sticky)]">
        <h2 className={`text-[10.5px] leading-[16px] font-semibold uppercase tracking-[0.055em] ${toneClass}`}>
          {title}
        </h2>
        <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)]">
          {items.length}
        </span>
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {items.map((item) => {
          const status = tracker.statuses.find((s) => s.id === item.status_id);
          const sla = slaByItemId[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`w-full px-3.5 py-2.5 text-left transition-colors duration-[110ms] flex items-center gap-3 cursor-pointer ${rowTintClass}`}
            >
              {tracker.traits.physical && item.code && (
                <span className="font-mono text-[11.5px] font-medium tabular-nums text-[var(--ink-tertiary)] shrink-0 w-[72px]">
                  {item.code}
                </span>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
                  {item.title}
                </div>
                {item.sla_due_at && (
                  <div className="text-[11px] font-mono tabular-nums text-[var(--ink-tertiary)] mt-0.5">
                    Due {formatDisplayTimestamp(item.sla_due_at, timezone)}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {tracker.traits.pipeline && status && <StatusPill status={status} />}
                {sla && sla.state !== 'none' && <SlaPill snapshot={sla} />}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function DeadlinesView() {
  const { activeTracker, items, settings, setSelectedItemId, setActiveModal } = useFolio();

  const nowIso = useMemo(
    () => nowIsoInTz(settings.calendar_config.iana_timezone),
    [settings.calendar_config.iana_timezone, items, activeTracker]
  );

  const grouped = useMemo(() => {
    const overdue: Item[] = [];
    const dueSoon: Item[] = [];
    const paused: Item[] = [];
    const onTrack: Item[] = [];
    const noDeadline: Item[] = [];
    const slaByItemId: Record<string, SlaSnapshot> = {};

    if (!activeTracker) {
      return { overdue, dueSoon, paused, onTrack, noDeadline, slaByItemId };
    }

    const doneIds = new Set(
      activeTracker.statuses.filter((s) => s.category === 'done').map((s) => s.id)
    );

    for (const item of items) {
      if (
        item.tracker_id !== activeTracker.id ||
        item.deleted_at !== null ||
        item.is_archived === 1 ||
        doneIds.has(item.status_id)
      ) {
        continue;
      }
      const snap = evaluateItemSla(item, activeTracker.sla_rules, settings.calendar_config, nowIso);
      slaByItemId[item.id] = snap;

      if (snap.state === 'breach') overdue.push(item);
      else if (snap.state === 'warn') dueSoon.push(item);
      else if (snap.state === 'paused') paused.push(item);
      else if (snap.state === 'ok') onTrack.push(item);
      else noDeadline.push(item);
    }

    const parseDue = (iso: string | null) => {
      if (!iso) return Number.MAX_SAFE_INTEGER;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
    };
    const byDueAsc = (a: Item, b: Item) => parseDue(a.sla_due_at) - parseDue(b.sla_due_at);

    overdue.sort(byDueAsc);
    dueSoon.sort(byDueAsc);
    onTrack.sort(byDueAsc);

    return { overdue, dueSoon, paused, onTrack, noDeadline, slaByItemId };
  }, [activeTracker, items, settings.calendar_config, nowIso]);

  if (!activeTracker || !activeTracker.traits.sla) {
    return null;
  }

  const totalOpen =
    grouped.overdue.length +
    grouped.dueSoon.length +
    grouped.paused.length +
    grouped.onTrack.length +
    grouped.noDeadline.length;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)]">
      {/* Summary Header */}
      <div className="min-h-[42px] px-3.5 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-3 text-[11.5px]">
          <span className="font-medium text-[var(--sla-breach-fg)]">
            <span className="font-mono tabular-nums font-semibold">{grouped.overdue.length}</span> overdue
          </span>
          <span className="font-medium text-[var(--sla-warn-fg)]">
            <span className="font-mono tabular-nums font-semibold">{grouped.dueSoon.length}</span> due soon
          </span>
          <span className="text-[var(--sla-paused-fg)]">
            <span className="font-mono tabular-nums font-semibold">{grouped.paused.length}</span> paused
          </span>
          <span className="text-[var(--sla-ok-fg)]">
            <span className="font-mono tabular-nums font-semibold">{grouped.onTrack.length}</span> on track
          </span>
        </div>

        <button
          type="button"
          onClick={() => setActiveModal({ type: 'working_calendar' })}
          className="h-[26px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms]"
        >
          Working Calendar &amp; Holidays
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {totalOpen === 0 ? (
          <div className="py-16 px-6 text-center text-[13px] text-[var(--ink-tertiary)]">
            No active deadlines right now.
          </div>
        ) : (
          <div className="flex flex-col">
            <DeadlineGroup
              title="Overdue / Breached"
              items={grouped.overdue}
              slaByItemId={grouped.slaByItemId}
              tracker={activeTracker}
              timezone={settings.calendar_config.iana_timezone}
              toneClass="text-[var(--sla-breach-fg)]"
              rowTintClass="bg-[color-mix(in_srgb,var(--sla-breach-bg)_38%,var(--bg-surface))] hover:bg-[color-mix(in_srgb,var(--sla-breach-bg)_55%,var(--bg-surface))]"
              onSelect={setSelectedItemId}
            />
            <DeadlineGroup
              title="Due Soon"
              items={grouped.dueSoon}
              slaByItemId={grouped.slaByItemId}
              tracker={activeTracker}
              timezone={settings.calendar_config.iana_timezone}
              toneClass="text-[var(--sla-warn-fg)]"
              onSelect={setSelectedItemId}
            />
            <DeadlineGroup
              title="Paused"
              items={grouped.paused}
              slaByItemId={grouped.slaByItemId}
              tracker={activeTracker}
              timezone={settings.calendar_config.iana_timezone}
              toneClass="text-[var(--sla-paused-fg)]"
              onSelect={setSelectedItemId}
            />
            <DeadlineGroup
              title="On Track"
              items={grouped.onTrack}
              slaByItemId={grouped.slaByItemId}
              tracker={activeTracker}
              timezone={settings.calendar_config.iana_timezone}
              toneClass="text-[var(--sla-ok-fg)]"
              onSelect={setSelectedItemId}
            />
            <DeadlineGroup
              title="No Deadline Set"
              items={grouped.noDeadline}
              slaByItemId={grouped.slaByItemId}
              tracker={activeTracker}
              timezone={settings.calendar_config.iana_timezone}
              onSelect={setSelectedItemId}
            />
          </div>
        )}
      </div>
    </div>
  );
}
