import { useMemo, useState } from 'react';
import { nowIsoInTz } from '../../core/datetime';
import { useFolio } from '../../state/folio-store';
import { SlaPill } from '../shared/SlaPill';
import { StatusIcon } from '../shared/StatusIcon';
import { SubitemBadge } from '../shared/SubitemBadge';
import { filterTrackerItems } from './FilterStrip';

export function KanbanView() {
  const {
    activeTracker,
    items,
    subtasksByItemId,
    settings,
    searchQuery,
    statusFilter,
    slaFilter,
    setItemStatus,
    setSelectedItemId,
  } = useFolio();

  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverStatusId, setDragOverStatusId] = useState<string | null>(null);

  const nowIso = useMemo(
    () => nowIsoInTz(settings.calendar_config.iana_timezone),
    [settings.calendar_config.iana_timezone, items, activeTracker]
  );

  const { filtered, slaByItemId } = useMemo(() => {
    if (!activeTracker) {
      return { filtered: [], slaByItemId: {} };
    }
    return filterTrackerItems(items, activeTracker, settings.calendar_config, nowIso, {
      statusFilter,
      slaFilter,
      searchQuery,
    });
  }, [activeTracker, items, settings.calendar_config, nowIso, statusFilter, slaFilter, searchQuery]);

  if (!activeTracker || !activeTracker.traits.pipeline) {
    return null;
  }

  const traits = activeTracker.traits;

  return (
    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden bg-[var(--bg-subtle)] p-3.5">
      <div className="flex gap-3 h-full items-start">
        {activeTracker.statuses.map((status) => {
          const columnItems = filtered.filter((item) => item.status_id === status.id);
          const isDropTarget = dragOverStatusId === status.id;

          return (
            <section
              key={status.id}
              data-testid={`kanban-col-${status.id}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverStatusId !== status.id) {
                  setDragOverStatusId(status.id);
                }
              }}
              onDragLeave={() => {
                setDragOverStatusId((prev) => (prev === status.id ? null : prev));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const droppedId = e.dataTransfer?.getData('text/plain') || draggedItemId;
                setDragOverStatusId(null);
                setDraggedItemId(null);
                if (droppedId) {
                  void setItemStatus(droppedId, status.id);
                }
              }}
              className={[
                'w-[274px] shrink-0 max-h-full flex flex-col rounded-[10px] border transition-colors duration-[110ms]',
                isDropTarget
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-canvas)]',
              ].join(' ')}
            >
              {/* Column header */}
              <div className="h-[34px] px-2.5 flex items-center gap-2 shrink-0 border-b border-[var(--border-subtle)]">
                <StatusIcon category={status.category} color={status.color} size={13} />
                <h3 className="text-[12px] font-semibold text-[var(--ink-primary)] truncate flex-1">
                  {status.label}
                </h3>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-tertiary)]">
                  {columnItems.length}
                </span>
              </div>

              {/* Cards list */}
              <div className="flex-1 min-h-[60px] overflow-y-auto p-2 flex flex-col gap-2">
                {columnItems.length === 0 ? (
                  <div className="py-6 text-center text-[11.5px] text-[var(--ink-tertiary)]">
                    Drop items here
                  </div>
                ) : (
                  columnItems.map((item) => {
                    const sla = slaByItemId[item.id];
                    const subtasks = (subtasksByItemId[item.id] ?? []).filter(
                      (s) => s.deleted_at === null
                    );
                    const doneCount = subtasks.filter((s) => s.done === 1).length;
                    const showMetaTop =
                      (traits.physical && Boolean(item.code)) ||
                      (traits.metrics && item.points !== null);
                    const showFooter =
                      (traits.sla && sla && sla.state !== 'none') ||
                      (traits.hierarchy && subtasks.length > 0);
                    const note = item.last_context_note.trim();

                    const isBreached = Boolean(
                      traits.sla && sla?.state === 'breach' && status.category !== 'done'
                    );
                    return (
                      <article
                        key={item.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedItemId(item.id);
                          e.dataTransfer?.setData('text/plain', item.id);
                          if (e.dataTransfer) {
                            e.dataTransfer.effectAllowed = 'move';
                          }
                        }}
                        onDragEnd={() => {
                          setDraggedItemId(null);
                          setDragOverStatusId(null);
                        }}
                        onClick={() => setSelectedItemId(item.id)}
                        className={[
                          'rounded-[8px] border p-2.5 flex flex-col gap-1.5 cursor-grab active:cursor-grabbing shadow-[var(--shadow-xs)] transition-all duration-[110ms]',
                          isBreached
                            ? 'border-[var(--sla-breach-border)] bg-[color-mix(in_srgb,var(--sla-breach-bg)_28%,var(--bg-surface))] hover:border-[var(--sla-breach-fg)]'
                            : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]',
                          draggedItemId === item.id ? 'opacity-50' : '',
                        ].join(' ')}
                      >
                        {showMetaTop && (
                          <div className="flex items-center justify-between gap-2">
                            {traits.physical && item.code ? (
                              <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-tertiary)]">
                                {item.code}
                              </span>
                            ) : (
                              <span />
                            )}
                            {traits.metrics && item.points !== null && (
                              <span className="font-mono text-[10.5px] font-medium tabular-nums text-[var(--ink-secondary)] px-1.5 py-0.5 rounded-[4px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                                {item.points} pts
                              </span>
                            )}
                          </div>
                        )}

                        <div className="text-[13px] leading-[18px] font-medium tracking-[-0.008em] text-[var(--ink-primary)]">
                          {item.title}
                        </div>

                        {note.length > 0 && (
                          <div className="text-[11.5px] leading-[16px] text-[var(--ink-secondary)] truncate">
                            {note}
                          </div>
                        )}

                        {showFooter && (
                          <div className="flex items-center justify-between gap-2 pt-1">
                            {traits.sla && sla && sla.state !== 'none' ? (
                              <SlaPill snapshot={sla} compact />
                            ) : (
                              <span />
                            )}
                            {traits.hierarchy && subtasks.length > 0 && (
                              <SubitemBadge done={doneCount} total={subtasks.length} />
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
