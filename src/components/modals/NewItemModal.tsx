import { useEffect, useMemo, useRef, useState } from 'react';
import { getTrackerItemLabels } from '../../core/presets';
import { parseQuickInput } from '../../core/quick-capture-parser';
import type { CustomFieldDef, PriorityLevel, Tracker } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { ModalShell } from './ModalShell';

const POINT_PILLS = [1, 3, 5];

export function NewItemModal() {
  const {
    activeModal,
    setActiveModal,
    trackers,
    activeTracker,
    createItemFromCapture,
  } = useFolio();

  const isOpen = activeModal?.type === 'new_item';
  const requestedTrackerId = activeModal?.type === 'new_item' ? activeModal.defaultTrackerId : undefined;

  const [targetTrackerId, setTargetTrackerId] = useState<string>('');
  const [titleInput, setTitleInput] = useState('');
  const [contextNote, setContextNote] = useState('');
  const [statusId, setStatusId] = useState('');
  const [slaTier, setSlaTier] = useState<string | null>(null);
  const [points, setPoints] = useState<number | null>(null);
  const [priority, setPriority] = useState<PriorityLevel | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, string | number | null>>({});
  const [createAnother, setCreateAnother] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);

  const targetTracker = useMemo(() => {
    if (targetTrackerId) {
      const found = trackers.find((t) => t.id === targetTrackerId);
      if (found) return found;
    }
    return activeTracker ?? trackers[0] ?? null;
  }, [targetTrackerId, trackers, activeTracker]);

  const resetFormForTracker = (tracker: Tracker | null) => {
    setTitleInput('');
    setContextNote('');
    setPoints(null);
    setPriority(null);
    setCustomValues({});
    setErrorMsg(null);
    if (tracker) {
      const initial =
        tracker.statuses.find((s) => s.category === 'backlog') ??
        tracker.statuses.find((s) => s.category === 'active') ??
        tracker.statuses[0];
      setStatusId(initial?.id ?? '');
      setSlaTier(tracker.traits.sla ? tracker.sla_rules.defaultTier || null : null);
    } else {
      setStatusId('');
      setSlaTier(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const initialTracker =
      (requestedTrackerId ? trackers.find((t) => t.id === requestedTrackerId) : undefined) ??
      activeTracker ??
      trackers[0] ??
      null;
    setTargetTrackerId(initialTracker?.id ?? '');
    setCreateAnother(false);
    setSubmitting(false);
    resetFormForTracker(initialTracker);
    window.setTimeout(() => titleRef.current?.focus(), 0);
  }, [isOpen, requestedTrackerId]);

  const parsed = useMemo(() => {
    if (!targetTracker) return null;
    return parseQuickInput(titleInput, targetTracker.traits, targetTracker.sla_rules);
  }, [titleInput, targetTracker]);

  if (!targetTracker || !parsed) {
    return null;
  }

  const { singular } = getTrackerItemLabels(targetTracker);
  const activeCustomFields = targetTracker.custom_fields.filter((f) => !f.archived);
  const effectiveTitle = parsed.cleanTitle.trim();
  const explicitInlineTokens = parsed.tokens.filter(
    (tok) => !(tok.kind === 'sla_tier' && parsed.slaTierIsDefault)
  );

  const handleClose = () => setActiveModal(null);

  const handleCustomFieldChange = (field: CustomFieldDef, raw: string) => {
    if (raw.trim() === '') {
      setCustomValues((prev) => ({ ...prev, [field.id]: null }));
      return;
    }
    if (field.type === 'number') {
      const num = Number(raw);
      setCustomValues((prev) => ({
        ...prev,
        [field.id]: Number.isFinite(num) ? num : null,
      }));
      return;
    }
    setCustomValues((prev) => ({ ...prev, [field.id]: raw }));
  };

  const handleSubmit = async () => {
    if (submitting || !effectiveTitle) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const resolvedSlaTier = targetTracker.traits.sla
        ? parsed.slaTierIsDefault
          ? slaTier
          : parsed.slaTier
        : null;
      const resolvedPoints = targetTracker.traits.metrics
        ? parsed.points ?? points
        : null;
      const resolvedPriority = parsed.priority ?? priority;

      await createItemFromCapture(targetTracker.id, titleInput, customValues, {
        overrideSlaTier: resolvedSlaTier,
        overridePoints: resolvedPoints,
        overrideStatusId: targetTracker.traits.pipeline && statusId ? statusId : undefined,
        overridePriority: resolvedPriority,
        contextNote,
      });

      if (createAnother) {
        resetFormForTracker(targetTracker);
        window.setTimeout(() => titleRef.current?.focus(), 0);
      } else {
        handleClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Could not create ${singular.toLowerCase()}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const hasControlsRow =
    targetTracker.traits.pipeline ||
    (targetTracker.traits.sla && targetTracker.sla_rules.tiers.length > 0) ||
    targetTracker.traits.metrics;

  return (
    <ModalShell
      open={isOpen}
      title={`New ${singular}`}
      subtitle={trackers.length > 1 ? targetTracker.name : undefined}
      onClose={handleClose}
      width={540}
      footer={
        <>
          <label className="flex items-center gap-2 text-[12px] text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={createAnother}
              onChange={(e) => setCreateAnother(e.target.checked)}
              className="w-3.5 h-3.5 rounded-[4px] accent-[var(--accent)]"
            />
            <span>Create another</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !effectiveTitle}
              onClick={() => void handleSubmit()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-45 transition-colors duration-[110ms]"
            >
              {submitting ? 'Creating...' : `Create ${singular}`}
            </button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-3.5" onKeyDown={handleKeyDown}>
        {/* Workspace selector only when multi-workspace is active */}
        {trackers.length > 1 && (
          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Workspace
            </span>
            <select
              value={targetTracker.id}
              onChange={(e) => {
                const next = trackers.find((t) => t.id === e.target.value) ?? null;
                setTargetTrackerId(e.target.value);
                resetFormForTracker(next);
              }}
              className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              {trackers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Title input (supports inline @3d / @5pts / @high shortcuts) */}
        <div className="flex flex-col gap-1.5">
          <input
            ref={titleRef}
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            aria-label={`${singular} title`}
            placeholder={targetTracker.vocabulary.placeholder || `${singular} title...`}
            className="w-full h-[38px] px-3 rounded-[8px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[14px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-ring)]"
          />

          {explicitInlineTokens.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10.5px] text-[var(--ink-tertiary)]">Detected:</span>
              {explicitInlineTokens.map((tok) => (
                <span
                  key={tok.kind}
                  className="h-[20px] px-1.5 rounded-[4px] bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10.5px] font-medium tabular-nums inline-flex items-center"
                >
                  {tok.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Optional 1-line Where I Left Off / Note */}
        <label className="flex flex-col gap-1">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
            Where I left off / Note (optional)
          </span>
          <input
            type="text"
            value={contextNote}
            onChange={(e) => setContextNote(e.target.value)}
            placeholder="Quick context so you can resume effortlessly..."
            className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--accent)]"
          />
        </label>

        {/* Trait-adaptive compact property controls */}
        {hasControlsRow && (
          <div className="grid grid-cols-2 gap-3 pt-1 max-[480px]:grid-cols-1">
            {targetTracker.traits.pipeline && (
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  {targetTracker.vocabulary.statusLabel}
                </span>
                <select
                  aria-label={targetTracker.vocabulary.statusLabel}
                  value={statusId}
                  onChange={(e) => setStatusId(e.target.value)}
                  className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  {targetTracker.statuses.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                Priority
              </span>
              <select
                aria-label="Priority"
                value={priority ?? ''}
                onChange={(e) => setPriority((e.target.value || null) as PriorityLevel | null)}
                className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="">None</option>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>

            {targetTracker.traits.sla && targetTracker.sla_rules.tiers.length > 0 && (
              <div className="flex flex-col gap-1 col-span-2 max-[480px]:col-span-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Deadline (SLA)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    aria-pressed={slaTier === null && parsed.slaTierIsDefault}
                    onClick={() => setSlaTier(null)}
                    className={[
                      'h-[28px] px-2.5 rounded-[6px] border text-[11.5px] font-medium transition-colors duration-[110ms]',
                      slaTier === null && parsed.slaTierIsDefault
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                    ].join(' ')}
                  >
                    None
                  </button>
                  {targetTracker.sla_rules.tiers.map((tier) => {
                    const active =
                      (!parsed.slaTierIsDefault && parsed.slaTier === tier.key) ||
                      (parsed.slaTierIsDefault && slaTier === tier.key);
                    return (
                      <button
                        key={tier.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSlaTier(tier.key)}
                        className={[
                          'h-[28px] px-2.5 rounded-[6px] border font-mono text-[11px] font-medium tabular-nums transition-colors duration-[110ms]',
                          active
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                        ].join(' ')}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {targetTracker.traits.metrics && (
              <div className="flex flex-col gap-1 col-span-2 max-[480px]:col-span-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Effort Points
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {POINT_PILLS.map((pts) => {
                    const active = parsed.points === pts || (parsed.points === null && points === pts);
                    return (
                      <button
                        key={pts}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPoints((prev) => (prev === pts ? null : pts))}
                        className={[
                          'h-[28px] px-2.5 rounded-[6px] border font-mono text-[11px] font-medium tabular-nums transition-colors duration-[110ms]',
                          active
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                        ].join(' ')}
                      >
                        {pts} pts
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={0}
                    aria-label="Custom effort points"
                    value={points ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setPoints(v === '' ? null : Number(v));
                    }}
                    placeholder="Other"
                    className="w-[74px] h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[11px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active Custom Fields */}
        {activeCustomFields.length > 0 && (
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)] max-[480px]:grid-cols-1">
            {activeCustomFields.map((field) => {
              const current = customValues[field.id];
              const strVal = current === null || current === undefined ? '' : String(current);
              return (
                <label key={field.id} className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                    {field.label}
                  </span>
                  {field.type === 'single_select' ? (
                    <select
                      value={strVal}
                      onChange={(e) => handleCustomFieldChange(field, e.target.value)}
                      className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="">Select...</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                      value={strVal}
                      onChange={(e) => handleCustomFieldChange(field, e.target.value)}
                      className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </label>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div className="px-3 py-2 rounded-[7px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] text-[var(--sla-breach-fg)]">
            {errorMsg}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
