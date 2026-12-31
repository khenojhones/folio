import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  computeSearchableValuesText,
  formatDisplayTimestamp,
  nowIsoInTz,
} from '../../core/datetime';
import { renderQrSvg } from '../../core/qr-svg';
import { evaluateItemSla, type SlaState } from '../../core/sla-engine';
import type { CustomFieldDef, Item, Subtask } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { StatusIcon } from '../shared/StatusIcon';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

function generateId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function safeQrSvg(payload: string, sizePx: number): string {
  const svg = renderQrSvg(payload, sizePx);
  return svg.startsWith('<svg') ? svg : '';
}

function getSlaPillStyles(state: SlaState): {
  fg: string;
  bg: string;
  border: string;
  extra?: CSSProperties;
} {
  switch (state) {
    case 'ok':
      return {
        fg: 'var(--sla-ok-fg)',
        bg: 'var(--sla-ok-bg)',
        border: 'var(--sla-ok-border)',
      };
    case 'warn':
      return {
        fg: 'var(--sla-warn-fg)',
        bg: 'var(--sla-warn-bg)',
        border: 'var(--sla-warn-border)',
      };
    case 'breach':
      return {
        fg: 'var(--sla-breach-fg)',
        bg: 'var(--sla-breach-bg)',
        border: 'var(--sla-breach-border)',
      };
    case 'paused':
      return {
        fg: 'var(--sla-paused-fg)',
        bg: 'var(--sla-paused-bg)',
        border: 'var(--sla-paused-border)',
        extra: {
          borderStyle: 'dashed',
          backgroundImage:
            'repeating-linear-gradient(-45deg, transparent, transparent 4px, rgba(135, 129, 118, 0.14) 4px, rgba(135, 129, 118, 0.14) 8px)',
        },
      };
    case 'met':
      return {
        fg: 'var(--sla-ok-fg)',
        bg: 'var(--sla-ok-bg)',
        border: 'var(--sla-ok-border)',
      };
    default:
      return {
        fg: 'var(--ink-secondary)',
        bg: 'var(--bg-subtle)',
        border: 'var(--border-default)',
      };
  }
}

interface CustomFieldRowProps {
  field: CustomFieldDef;
  value: string | number | null | undefined;
  onCommit: (field: CustomFieldDef, nextVal: string | number | null) => Promise<void>;
}

function CustomFieldRow({ field, value, onCommit }: CustomFieldRowProps) {
  const stringVal = value === null || value === undefined ? '' : String(value);
  const [draft, setDraft] = useState(stringVal);

  useEffect(() => {
    setDraft(stringVal);
  }, [stringVal, field.id]);

  const commitDraft = async () => {
    if (draft === stringVal) return;
    if (field.type === 'number') {
      const trimmed = draft.trim();
      if (trimmed === '') {
        await onCommit(field, null);
        return;
      }
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        await onCommit(field, parsed);
      } else {
        setDraft(stringVal);
      }
      return;
    }
    await onCommit(field, draft.trim() === '' ? null : draft);
  };

  const inputId = `inspector-cf-${field.id}`;

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={inputId}
        className="text-[11px] font-medium text-[var(--ink-secondary)]"
      >
        {field.label}
      </label>
      {field.type === 'single_select' ? (
        <select
          id={inputId}
          aria-label={field.label}
          value={stringVal}
          onChange={(e) => {
            const next = e.target.value;
            void onCommit(field, next === '' ? null : next);
          }}
          className="h-[32px] px-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
        >
          <option value="">—</option>
          {(field.options ?? []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={inputId}
          aria-label={field.label}
          type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commitDraft()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void commitDraft();
            }
          }}
          className={[
            'h-[32px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]',
            field.type === 'number' || field.type === 'date' ? 'font-mono tabular-nums text-[12px]' : '',
          ].join(' ')}
        />
      )}
    </div>
  );
}

export function ItemInspector() {
  const {
    items,
    trackers,
    settings,
    selectedItemId,
    activeModal,
    subtasksByItemId,
    eventsByItemId,
    setSelectedItemId,
    updateItem,
    setItemStatus,
    updateContextNote,
    toggleSlaPause,
    loadSubtasks,
    upsertSubtask,
    softDeleteSubtask,
    loadEvents,
    setActiveModal,
  } = useFolio();

  const liveItem = useMemo(
    () => (selectedItemId ? items.find((i) => i.id === selectedItemId) ?? null : null),
    [items, selectedItemId]
  );

  const liveTracker = useMemo(
    () => (liveItem ? trackers.find((t) => t.id === liveItem.tracker_id) ?? null : null),
    [liveItem, trackers]
  );

  const [titleDraft, setTitleDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [newSubtaskText, setNewSubtaskText] = useState('');

  useEffect(() => {
    if (!liveItem) return;
    setTitleDraft(liveItem.title);
  }, [liveItem?.id, liveItem?.title]);

  useEffect(() => {
    if (!liveItem) return;
    setNoteDraft(liveItem.last_context_note);
  }, [liveItem?.id, liveItem?.last_context_note]);

  useEffect(() => {
    setNewSubtaskText('');
  }, [liveItem?.id]);

  useEffect(() => {
    if (!liveItem || !liveTracker) return;
    void loadEvents(liveItem.id);
    if (liveTracker.traits.hierarchy) {
      void loadSubtasks(liveItem.id);
    }
  }, [liveItem?.id, liveTracker?.id, liveTracker?.traits.hierarchy, loadEvents, loadSubtasks]);

  useEffect(() => {
    if (!selectedItemId || activeModal !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedItemId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItemId, activeModal, setSelectedItemId]);

  const isOpen = Boolean(liveItem && liveTracker);
  const { mounted, exiting } = useAnimatedPresence(isOpen, 180);
  const lastRef = useRef<{ item: Item; tracker: NonNullable<typeof liveTracker> } | null>(null);
  if (liveItem && liveTracker) {
    lastRef.current = { item: liveItem, tracker: liveTracker };
  }

  const item = liveItem && liveTracker ? liveItem : lastRef.current?.item ?? null;
  const tracker = liveItem && liveTracker ? liveTracker : lastRef.current?.tracker ?? null;

  if (!mounted || !item || !tracker) {
    return null;
  }

  const tz = settings.calendar_config.iana_timezone;
  const nowIso = nowIsoInTz(tz);
  const currentStatus = tracker.statuses.find((s) => s.id === item.status_id) ?? null;
  const activeCustomFields = tracker.custom_fields.filter((f) => !f.archived);
  const subtasks = subtasksByItemId[item.id] ?? [];
  const doneCount = subtasks.filter((s) => s.done === 1).length;
  const events = eventsByItemId[item.id] ?? [];

  const slaSnapshot = tracker.traits.sla
    ? evaluateItemSla(item, tracker.sla_rules, settings.calendar_config, nowIso)
    : null;
  const slaStyles = slaSnapshot ? getSlaPillStyles(slaSnapshot.state) : null;

  const qrSvg = tracker.traits.physical ? safeQrSvg(item.code || item.id, 96) : '';

  const saveTitle = async () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(item.title);
      return;
    }
    if (trimmed === item.title) return;
    const nextItem: Item = { ...item, title: trimmed };
    await updateItem(nextItem, {
      event_type: 'field_updated',
      message: `Renamed item to "${trimmed}"`,
    });
  };

  const saveContextNote = async () => {
    if (noteDraft === item.last_context_note) return;
    await updateContextNote(item.id, noteDraft);
  };

  const handleCustomFieldCommit = async (
    field: CustomFieldDef,
    nextVal: string | number | null
  ) => {
    const nextCustomValues = { ...item.custom_values, [field.id]: nextVal };
    const nextItem: Item = {
      ...item,
      custom_values: nextCustomValues,
      searchable_values_text: computeSearchableValuesText(
        nextCustomValues,
        tracker.custom_fields
      ),
    };
    await updateItem(nextItem, {
      event_type: 'field_updated',
      message: `Updated ${field.label}`,
    });
  };

  const handleAddSubtask = async () => {
    const text = newSubtaskText.trim();
    if (!text) return;
    const nextOrder =
      subtasks.length > 0 ? Math.max(...subtasks.map((s) => s.sort_order)) + 1 : 0;
    const subtask: Subtask = {
      id: generateId(),
      item_id: item.id,
      text,
      done: 0,
      sort_order: nextOrder,
      deleted_at: null,
      updated_at: nowIsoInTz(tz),
    };
    setNewSubtaskText('');
    await upsertSubtask(subtask);
  };

  const handleToggleSubtask = async (subtask: Subtask) => {
    await upsertSubtask({
      ...subtask,
      done: subtask.done === 1 ? 0 : 1,
      updated_at: nowIsoInTz(tz),
    });
  };

  return (
    <>
      {/* Light scrim */}
      <div
        data-exiting={exiting ? 'true' : 'false'}
        className={[
          'no-print fixed inset-x-0 bottom-0 top-[36px] z-[var(--z-inspector)] bg-[rgba(24,23,21,0.16)]',
          exiting ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in',
        ].join(' ')}
        onClick={() => {
          if (!exiting) setSelectedItemId(null);
        }}
        aria-hidden="true"
      />

      {/* Right Slide-Over Inspector */}
      <aside
        data-overlay="inspector"
        data-exiting={exiting ? 'true' : 'false'}
        data-ink={tracker.ink}
        role="complementary"
        aria-label="Item inspector"
        className={[
          'no-print fixed top-[42px] right-[6px] bottom-[6px] z-[var(--z-inspector)] w-[432px] max-w-[calc(100vw-12px)] rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] flex flex-col overflow-hidden',
          exiting ? 'animate-drawer-out pointer-events-none' : 'animate-drawer-in',
        ].join(' ')}
      >
        {/* Header */}
        <div className="min-h-[46px] px-4 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {tracker.traits.physical && item.code && (
              <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink-secondary)] px-1.5 py-0.5 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-default)] shrink-0">
                {item.code}
              </span>
            )}
            <span className="text-[11.5px] font-medium text-[var(--ink-tertiary)] truncate">
              {tracker.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedItemId(null)}
            aria-label="Close inspector"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms] shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 flex flex-col gap-4">
          {/* Title & Status Row */}
          <div className="flex flex-col gap-2">
            <input
              type="text"
              aria-label="Item title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void saveTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void saveTitle();
                }
              }}
              className="w-full px-1.5 py-1 -mx-1.5 rounded-[6px] bg-transparent text-[16px] leading-[22px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
            />

            {tracker.traits.pipeline && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="inspector-status-select"
                  className="text-[11px] font-medium text-[var(--ink-tertiary)] shrink-0"
                >
                  {tracker.vocabulary.statusLabel}
                </label>
                <div className="relative inline-flex items-center">
                  <span className="absolute left-2 pointer-events-none flex items-center">
                    <StatusIcon
                      category={currentStatus?.category ?? 'backlog'}
                      color={currentStatus?.color ?? 'var(--ink-tertiary)'}
                      size={12}
                    />
                  </span>
                  <select
                    id="inspector-status-select"
                    aria-label={tracker.vocabulary.statusLabel}
                    value={item.status_id}
                    onChange={(e) => void setItemStatus(item.id, e.target.value)}
                    className="h-[26px] pl-6 pr-6 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                  >
                    {tracker.statuses.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                {tracker.traits.metrics && item.points !== null && (
                  <span className="ml-auto font-mono text-[11px] font-medium tabular-nums px-1.5 py-0.5 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                    {item.points} pts
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Dedicated 1-Line "Where I Left Off" Note */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="inspector-context-note"
              className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]"
            >
              Where I Left Off
            </label>
            <input
              id="inspector-context-note"
              type="text"
              aria-label="Where I Left Off"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => void saveContextNote()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void saveContextNote();
                }
              }}
              placeholder="One-line breadcrumb for next time..."
              className="h-[34px] px-2.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:shadow-[0_0_0_2px_var(--accent-ring)]"
            />
          </div>

          {/* SLA Status & Pause/Resume Clock (strictly omitted when !traits.sla) */}
          {tracker.traits.sla && slaSnapshot && slaStyles && (
            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                  SLA Clock
                </span>
                <button
                  type="button"
                  onClick={() => void toggleSlaPause(item.id)}
                  className="h-[26px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms] active:scale-[0.97]"
                >
                  {item.sla_paused_at ? 'Resume Clock' : 'Pause Clock'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                {slaSnapshot.state !== 'none' ? (
                  <span
                    data-sla-state={slaSnapshot.state}
                    style={{
                      color: slaStyles.fg,
                      backgroundColor: slaStyles.bg,
                      borderColor: slaStyles.border,
                      ...slaStyles.extra,
                    }}
                    className="relative overflow-hidden inline-flex items-center h-[24px] px-2 rounded-[6px] border font-mono text-[11px] font-medium tabular-nums"
                  >
                    <span>{slaSnapshot.label}</span>
                    {slaSnapshot.state !== 'paused' && slaSnapshot.state !== 'met' && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 bottom-0 h-[2px] w-full bg-current opacity-20"
                      />
                    )}
                    {slaSnapshot.state !== 'paused' && slaSnapshot.state !== 'met' && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 bottom-0 h-[2px] bg-current"
                        style={{ width: `${Math.min(100, Math.max(0, slaSnapshot.pct))}%` }}
                      />
                    )}
                  </span>
                ) : (
                  <span className="text-[12px] text-[var(--ink-tertiary)]">No SLA tier</span>
                )}

                {item.sla_due_at && (
                  <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                    Due {formatDisplayTimestamp(item.sla_due_at, tz)}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Custom Fields (skipping archived definitions) */}
          {activeCustomFields.length > 0 && (
            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2.5">
              <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                Details
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {activeCustomFields.map((field) => (
                  <CustomFieldRow
                    key={field.id}
                    field={field}
                    value={item.custom_values[field.id]}
                    onCommit={handleCustomFieldCommit}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Sub-items Checklist (strictly omitted when !traits.hierarchy) */}
          {tracker.traits.hierarchy && (
            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                  Sub-items
                </span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                  {doneCount}/{subtasks.length}
                </span>
              </div>

              {subtasks.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {subtasks.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex items-center gap-2 px-1.5 py-1 rounded-[6px] hover:bg-[var(--bg-hover)] group"
                    >
                      <input
                        type="checkbox"
                        checked={sub.done === 1}
                        onChange={() => void handleToggleSubtask(sub)}
                        aria-label={`Toggle sub-item ${sub.text}`}
                        className="w-3.5 h-3.5 rounded-[4px] accent-[var(--accent)] shrink-0 cursor-pointer"
                      />
                      <span
                        className={[
                          'flex-1 min-w-0 text-[12.5px] truncate',
                          sub.done === 1
                            ? 'line-through text-[var(--ink-tertiary)]'
                            : 'text-[var(--ink-primary)]',
                        ].join(' ')}
                      >
                        {sub.text}
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete sub-item ${sub.text}`}
                        onClick={() => void softDeleteSubtask(sub.id, item.id)}
                        className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[var(--ink-tertiary)] hover:text-[var(--sla-breach-fg)] hover:bg-[var(--sla-breach-bg)] transition-colors duration-[110ms] shrink-0"
                      >
                        <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M4 4L12 12M12 4L4 12"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                          />
                        </svg>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Add sub-item"
                  value={newSubtaskText}
                  onChange={(e) => setNewSubtaskText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddSubtask();
                    }
                  }}
                  placeholder="Add sub-item..."
                  className="flex-1 min-w-0 h-[30px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]"
                />
                <button
                  type="button"
                  onClick={() => void handleAddSubtask()}
                  disabled={!newSubtaskText.trim()}
                  className="h-[30px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                >
                  Add
                </button>
              </div>
            </div>
          )}

          {/* QR Sticker Card (strictly omitted when !traits.physical) */}
          {tracker.traits.physical && (
            <div
              data-section="qr-card"
              className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2"
            >
              <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                QR Sticker
              </span>
              <div className="p-3 rounded-[9px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] flex items-center gap-3">
                {qrSvg && (
                  <div
                    className="w-[84px] h-[84px] rounded-[6px] bg-white border border-[var(--border-default)] p-1 flex items-center justify-center shrink-0 [&>svg]:w-full [&>svg]:h-full"
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                )}
                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <div className="font-mono text-[16px] font-bold tracking-[0.03em] tabular-nums text-[var(--ink-primary)]">
                    {item.code || item.id.slice(0, 8)}
                  </div>
                  <div className="text-[11px] text-[var(--ink-tertiary)] truncate">
                    {item.title}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveModal({ type: 'claim_stub_print', itemId: item.id })
                    }
                    className="self-start h-[26px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)] transition-colors duration-[110ms] active:scale-[0.97]"
                  >
                    Print Claim Stub
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Chain of Custody Immutable Timeline */}
          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
            <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
              Chain of Custody
            </span>
            {events.length === 0 ? (
              <p className="text-[12px] text-[var(--ink-tertiary)]">No activity recorded yet.</p>
            ) : (
              <ol className="flex flex-col gap-2.5">
                {events.map((evt) => (
                  <li key={evt.id} className="relative pl-4 flex flex-col gap-0.5">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[var(--border-strong)] absolute left-0 top-[6px]"
                    />
                    <div className="text-[12px] leading-[17px] text-[var(--ink-primary)]">
                      {evt.message}
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px] text-[var(--ink-tertiary)]">
                      <span className="font-mono tabular-nums">
                        {formatDisplayTimestamp(evt.created_at, tz)}
                      </span>
                      {evt.actor_name && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[var(--ink-secondary)]">
                            {evt.actor_name}
                          </span>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
