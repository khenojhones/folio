import { save } from '@tauri-apps/plugin-dialog';
import { useEffect, useMemo, useRef, useState } from 'react';
import { exportBlueprint } from '../../core/blueprint-codec';
import { nowIsoInTz } from '../../core/datetime';
import { INKS } from '../../core/presets';
import type {
  CustomFieldDef,
  CustomFieldType,
  InkName,
  SlaRules,
  StatusCategory,
  Tracker,
  TrackerStatus,
  TrackerVocabulary,
  TraitFlags,
  TraitKey,
} from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { StatusIcon } from '../shared/StatusIcon';
import { ModalShell } from './ModalShell';

const TRAIT_META: Array<{ key: TraitKey; label: string; desc: string }> = [
  { key: 'pipeline', label: 'Pipeline / Kanban', desc: 'Status pills, Kanban board, stage transitions.' },
  { key: 'sla', label: 'Timekeeper (SLA)', desc: 'Working-day deadlines, burn bar, pause clock.' },
  { key: 'physical', label: 'Physical Bridge', desc: 'Control codes, stamp HUD, QR stickers, claim stubs.' },
  { key: 'hierarchy', label: 'Hierarchy / Sub-items', desc: 'Checklist sub-items and progress badges.' },
  { key: 'metrics', label: 'Metrics / Points', desc: 'Numeric point badges and live rollups.' },
];

const STATUS_CATEGORIES: StatusCategory[] = ['backlog', 'active', 'paused', 'done'];
const FIELD_TYPES: CustomFieldType[] = ['text', 'single_select', 'date', 'number'];

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${rand}`;
}

function slugFileName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'tracker';
}

function formatErr(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export function TrackerSettingsModal() {
  const {
    activeModal,
    setActiveModal,
    trackers,
    items,
    settings,
    client,
    upsertTracker,
    remapAndDeleteStatus,
    softDeleteTracker,
  } = useFolio();

  const trackerId = activeModal?.type === 'tracker_settings' ? activeModal.trackerId : null;
  const isOpen = Boolean(trackerId);
  const liveTracker = useMemo(
    () => (trackerId ? trackers.find((t) => t.id === trackerId) ?? null : null),
    [trackerId, trackers]
  );
  const lastTrackerRef = useRef<Tracker | null>(null);
  if (liveTracker) lastTrackerRef.current = liveTracker;
  const tracker = liveTracker ?? lastTrackerRef.current;

  const [name, setName] = useState('');
  const [ink, setInk] = useState<InkName>('prussian');
  const [vocabulary, setVocabulary] = useState<TrackerVocabulary>({
    statusLabel: 'Status',
    placeholder: '',
    secondaryLabel: '',
    codePrefix: '',
  });
  const [traits, setTraits] = useState<TraitFlags>({
    pipeline: true,
    sla: false,
    physical: false,
    hierarchy: false,
    metrics: false,
  });
  const [statuses, setStatuses] = useState<TrackerStatus[]>([]);
  const [slaRules, setSlaRules] = useState<SlaRules>({
    tiers: [],
    defaultTier: '',
    warningPct: 20,
  });
  const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);

  const [pendingDeleteStatusId, setPendingDeleteStatusId] = useState<string | null>(null);
  const [remapTargetId, setRemapTargetId] = useState<string>('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setBusy(false);
    if (!isOpen || !liveTracker) return;
    setName(liveTracker.name);
    setInk(liveTracker.ink);
    setVocabulary({ ...liveTracker.vocabulary });
    setTraits({ ...liveTracker.traits });
    setStatuses(liveTracker.statuses.map((s) => ({ ...s })));
    setSlaRules({
      tiers: liveTracker.sla_rules.tiers.map((t) => ({ ...t })),
      defaultTier: liveTracker.sla_rules.defaultTier,
      warningPct: liveTracker.sla_rules.warningPct,
    });
    setCustomFields(
      liveTracker.custom_fields.map((f) => ({
        ...f,
        ...(f.options ? { options: [...f.options] } : {}),
      }))
    );
    setPendingDeleteStatusId(null);
    setRemapTargetId('');
    setConfirmArchive(false);
    setFeedback(null);
  }, [isOpen, liveTracker?.id]);

  const activeItemCountByStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!tracker) return counts;
    for (const item of items) {
      if (item.tracker_id !== tracker.id) continue;
      if (item.deleted_at !== null || item.is_archived === 1) continue;
      counts[item.status_id] = (counts[item.status_id] ?? 0) + 1;
    }
    return counts;
  }, [items, tracker]);

  if (!tracker) return null;

  const handleClose = () => setActiveModal(null);

  const buildDraftTracker = (): Tracker => ({
    ...tracker,
    name: name.trim() || tracker.name,
    ink,
    vocabulary: { ...vocabulary },
    traits: { ...traits },
    statuses: statuses.map((s) => ({ ...s })),
    sla_rules: {
      tiers: slaRules.tiers.map((t) => ({ ...t })),
      defaultTier:
        slaRules.tiers.some((t) => t.key === slaRules.defaultTier)
          ? slaRules.defaultTier
          : (slaRules.tiers[0]?.key ?? ''),
      warningPct: Math.max(0, Math.min(100, Number(slaRules.warningPct) || 0)),
    },
    custom_fields: customFields.map((f) => ({
      ...f,
      ...(f.type === 'single_select' ? { options: f.options ?? [] } : {}),
    })),
    updated_at: nowIsoInTz(settings.calendar_config.iana_timezone),
  });

  const handleToggleTrait = (key: TraitKey) => {
    setTraits((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleStatusChange = <K extends keyof TrackerStatus>(
    id: string,
    field: K,
    value: TrackerStatus[K]
  ) => {
    setStatuses((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const handleAddStatus = () => {
    const id = makeShortId('st');
    setStatuses((prev) => [
      ...prev,
      { id, label: 'New Stage', color: '#57534c', category: 'active' },
    ]);
  };

  const handleRequestRemoveStatus = (statusId: string) => {
    setFeedback(null);
    if (statuses.length <= 1) {
      setFeedback({ kind: 'err', text: 'A tracker must keep at least one status.' });
      return;
    }
    const activeCount = activeItemCountByStatus[statusId] ?? 0;
    if (activeCount > 0) {
      const firstOther = statuses.find((s) => s.id !== statusId)?.id ?? '';
      setPendingDeleteStatusId(statusId);
      setRemapTargetId(firstOther);
      return;
    }
    setStatuses((prev) => prev.filter((s) => s.id !== statusId));
    if (pendingDeleteStatusId === statusId) {
      setPendingDeleteStatusId(null);
    }
  };

  const handleConfirmRemapAndDelete = async (statusId: string) => {
    if (!remapTargetId || remapTargetId === statusId) {
      setFeedback({ kind: 'err', text: 'Pick a replacement status before deleting.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await remapAndDeleteStatus(tracker.id, statusId, remapTargetId);
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      setPendingDeleteStatusId(null);
      setRemapTargetId('');
      setFeedback({ kind: 'ok', text: 'Status removed and active items remapped.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Failed to remap items.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddTier = () => {
    const key = makeShortId('tier');
    setSlaRules((prev) => ({
      ...prev,
      tiers: [...prev.tiers, { key, label: 'New Tier', workDays: 5 }],
      defaultTier: prev.defaultTier || key,
    }));
  };

  const handleUpdateTier = (
    idx: number,
    patch: Partial<{ key: string; label: string; workDays: number }>
  ) => {
    setSlaRules((prev) => {
      const prevTier = prev.tiers[idx];
      const nextTiers = prev.tiers.map((t, i) => (i === idx ? { ...t, ...patch } : t));
      const nextDefault =
        prevTier && prev.defaultTier === prevTier.key && patch.key
          ? patch.key
          : prev.defaultTier;
      return { ...prev, tiers: nextTiers, defaultTier: nextDefault };
    });
  };

  const handleRemoveTier = (idx: number) => {
    setSlaRules((prev) => {
      if (prev.tiers.length <= 1) return prev;
      const nextTiers = prev.tiers.filter((_, i) => i !== idx);
      const nextDefault = nextTiers.some((t) => t.key === prev.defaultTier)
        ? prev.defaultTier
        : (nextTiers[0]?.key ?? '');
      return { ...prev, tiers: nextTiers, defaultTier: nextDefault };
    });
  };

  const handleAddField = () => {
    setCustomFields((prev) => [
      ...prev,
      { id: makeShortId('fld'), label: 'New Field', type: 'text', archived: false },
    ]);
  };

  const handleUpdateField = (id: string, patch: Partial<CustomFieldDef>) => {
    setCustomFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const handleExportBlueprint = async () => {
    setFeedback(null);
    try {
      const nowIso = nowIsoInTz(settings.calendar_config.iana_timezone);
      const draft = buildDraftTracker();
      const blueprint = exportBlueprint(draft, nowIso);
      const destPath = await save({
        defaultPath: `${slugFileName(draft.name)}.blueprint.json`,
        title: 'Export Tracker Blueprint',
        filters: [{ name: 'Folio Blueprint', extensions: ['json'] }],
      });
      if (!destPath) return;
      await client.exportTextFile(destPath, JSON.stringify(blueprint, null, 2));
      setFeedback({
        kind: 'ok',
        text: 'Exported reusable blueprint template (no private items included).',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Failed to export blueprint.'),
      });
    }
  };

  const handleArchiveTracker = async () => {
    setBusy(true);
    try {
      await softDeleteTracker(tracker.id);
      handleClose();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Failed to archive tracker.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (pendingDeleteStatusId !== null) {
      setFeedback({
        kind: 'err',
        text: 'Finish or cancel the pending status remap before saving.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await upsertTracker(buildDraftTracker());
      handleClose();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Could not save tracker settings.'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={isOpen}
      title="Workspace Settings"
      subtitle={`Customize ${tracker.name} identity, tools, workflow stages, and fields.`}
      onClose={handleClose}
      width={600}
      footer={
        <>
          <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)] tabular-nums">
            {statuses.length} {statuses.length === 1 ? 'stage' : 'stages'}
          </span>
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
              disabled={busy}
              onClick={() => void handleSave()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </>
      }
    >
      {/* Identity */}
      <section className="flex flex-col gap-2.5">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Identity &amp; Ink
        </h3>
        <div className="grid grid-cols-[1fr_92px] gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">Code Prefix</span>
            <input
              type="text"
              value={vocabulary.codePrefix}
              onChange={(e) =>
                setVocabulary((prev) => ({ ...prev, codePrefix: e.target.value }))
              }
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {INKS.map((inkDef) => {
            const selected = inkDef.key === ink;
            const hex = settings.theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
            return (
              <button
                key={inkDef.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setInk(inkDef.key)}
                className={[
                  'h-[28px] px-2 rounded-[6px] border flex items-center gap-1.5 text-[11.5px] font-medium',
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]',
                ].join(' ')}
              >
                <span
                  className="w-3 h-3 rounded-[3px] shrink-0"
                  style={{ backgroundColor: hex }}
                  aria-hidden="true"
                />
                <span>{inkDef.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Vocabulary */}
      <section className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Vocabulary
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">Item Singular</span>
            <input
              type="text"
              placeholder="e.g., Record, Task, Entry"
              value={vocabulary.itemSingular ?? ''}
              onChange={(e) =>
                setVocabulary((prev) => ({ ...prev, itemSingular: e.target.value }))
              }
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">Item Plural</span>
            <input
              type="text"
              placeholder="e.g., Records, Tasks, Entries"
              value={vocabulary.itemPlural ?? ''}
              onChange={(e) =>
                setVocabulary((prev) => ({ ...prev, itemPlural: e.target.value }))
              }
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">Status Label</span>
            <input
              type="text"
              value={vocabulary.statusLabel}
              onChange={(e) =>
                setVocabulary((prev) => ({ ...prev, statusLabel: e.target.value }))
              }
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">Secondary Label</span>
            <input
              type="text"
              value={vocabulary.secondaryLabel}
              onChange={(e) =>
                setVocabulary((prev) => ({ ...prev, secondaryLabel: e.target.value }))
              }
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-[11.5px] text-[var(--ink-secondary)]">Capture Placeholder</span>
          <input
            type="text"
            value={vocabulary.placeholder}
            onChange={(e) =>
              setVocabulary((prev) => ({ ...prev, placeholder: e.target.value }))
            }
            className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </label>
      </section>

      {/* Active Traits */}
      <section className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
            Active Tools
          </h3>
          <span className="text-[11px] text-[var(--ink-tertiary)] truncate">
            Pages: Briefing, All {vocabulary.itemPlural?.trim() || 'Items'}
            {traits.pipeline ? ', Board' : ''}
            {traits.sla ? ', Deadlines' : ''}
            {traits.physical ? ', Codes & Print' : ''}
            , Completed
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          {TRAIT_META.map((meta) => {
            const on = traits[meta.key];
            return (
              <label
                key={meta.key}
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-default)] transition-colors duration-[110ms]"
              >
                <span className="flex flex-col min-w-0">
                  <span className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                    {meta.label}
                  </span>
                  <span className="text-[11px] text-[var(--ink-tertiary)]">{meta.desc}</span>
                </span>
                <span className="relative inline-flex items-center shrink-0">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => handleToggleTrait(meta.key)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={[
                      'w-8 h-[18px] rounded-full p-[2px] transition-colors duration-[140ms] flex items-center',
                      on ? 'bg-[var(--accent)] justify-end' : 'bg-[var(--border-strong)] justify-start',
                    ].join(' ')}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-[var(--shadow-xs)]" />
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Statuses */}
      <section className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
            Statuses
          </h3>
          <button
            type="button"
            onClick={handleAddStatus}
            className="h-[24px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--ink-secondary)]"
          >
            + Add Status
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {statuses.map((st) => {
            const activeCount = activeItemCountByStatus[st.id] ?? 0;
            const isPendingDelete = pendingDeleteStatusId === st.id;
            const otherStatuses = statuses.filter((o) => o.id !== st.id);

            return (
              <div
                key={st.id}
                data-testid={`status-row-${st.id}`}
                className="p-2 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col gap-2"
              >
                <div className="flex items-center gap-1.5">
                  <StatusIcon category={st.category} color={st.color} size={13} />
                  <input
                    type="color"
                    aria-label={`Color for ${st.label}`}
                    value={st.color}
                    onChange={(e) => handleStatusChange(st.id, 'color', e.target.value)}
                    className="w-6 h-6 rounded-[4px] border border-[var(--border-default)] bg-transparent cursor-pointer shrink-0 p-0"
                  />
                  <input
                    type="text"
                    aria-label={`Status label ${st.id}`}
                    value={st.label}
                    onChange={(e) => handleStatusChange(st.id, 'label', e.target.value)}
                    className="flex-1 min-w-0 h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <select
                    aria-label={`Category for ${st.label}`}
                    value={st.category}
                    onChange={(e) =>
                      handleStatusChange(st.id, 'category', e.target.value as StatusCategory)
                    }
                    className="h-[28px] px-1.5 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] text-[var(--ink-primary)]"
                  >
                    {STATUS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <span
                    className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)] w-5 text-right shrink-0"
                    title={`${activeCount} active items`}
                  >
                    {activeCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRequestRemoveStatus(st.id)}
                    className="h-[26px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--sla-breach-border)] hover:text-[var(--sla-breach-fg)] text-[11px] font-medium text-[var(--ink-secondary)] shrink-0"
                  >
                    Remove
                  </button>
                </div>

                {isPendingDelete && (
                  <div className="p-2 rounded-[6px] border border-[var(--sla-warn-border)] bg-[var(--sla-warn-bg)] flex flex-col gap-2">
                    <p className="text-[11.5px] text-[var(--sla-warn-fg)]">
                      {activeCount} active {activeCount === 1 ? 'item' : 'items'} currently in{' '}
                      <strong>{st.label}</strong>. Choose a destination status before deleting.
                    </p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="sr-only" htmlFor={`remap-${st.id}`}>
                        Move items from {st.label} to
                      </label>
                      <select
                        id={`remap-${st.id}`}
                        aria-label={`Move items from ${st.label} to`}
                        value={remapTargetId}
                        onChange={(e) => setRemapTargetId(e.target.value)}
                        className="flex-1 min-w-[140px] h-[28px] px-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
                      >
                        <option value="">Select destination...</option>
                        {otherStatuses.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !remapTargetId}
                        onClick={() => void handleConfirmRemapAndDelete(st.id)}
                        className="h-[28px] px-2.5 rounded-[6px] bg-[var(--sla-breach-fg)] text-white text-[11.5px] font-medium disabled:opacity-50"
                      >
                        Remap &amp; Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingDeleteStatusId(null);
                          setRemapTargetId('');
                        }}
                        className="h-[28px] px-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] text-[var(--ink-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SLA Tiers (only rendered when SLA trait ON) */}
      {traits.sla && (
        <section className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              SLA Tiers
            </h3>
            <button
              type="button"
              onClick={handleAddTier}
              className="h-[24px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--ink-secondary)]"
            >
              + Add SLA Tier
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px] text-[var(--ink-secondary)]">Default Tier</span>
              <select
                value={slaRules.defaultTier}
                onChange={(e) =>
                  setSlaRules((prev) => ({ ...prev, defaultTier: e.target.value }))
                }
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
              >
                {slaRules.tiers.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px] text-[var(--ink-secondary)]">
                Warning Threshold (%)
              </span>
              <input
                type="number"
                min={0}
                max={100}
                value={slaRules.warningPct}
                onChange={(e) =>
                  setSlaRules((prev) => ({
                    ...prev,
                    warningPct: Number(e.target.value),
                  }))
                }
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] tabular-nums text-[var(--ink-primary)]"
              />
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            {slaRules.tiers.map((tier, idx) => (
              <div key={`${tier.key}-${idx}`} className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={`Tier key ${idx + 1}`}
                  value={tier.key}
                  onChange={(e) => handleUpdateTier(idx, { key: e.target.value })}
                  className="w-[72px] h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[11.5px] text-[var(--ink-primary)]"
                />
                <input
                  type="text"
                  aria-label={`Tier label ${idx + 1}`}
                  value={tier.label}
                  onChange={(e) => handleUpdateTier(idx, { label: e.target.value })}
                  className="flex-1 min-w-0 h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
                />
                <input
                  type="number"
                  min={1}
                  aria-label={`Tier work days ${idx + 1}`}
                  value={tier.workDays}
                  onChange={(e) =>
                    handleUpdateTier(idx, {
                      workDays: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-[62px] h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] tabular-nums text-[var(--ink-primary)]"
                />
                <button
                  type="button"
                  disabled={slaRules.tiers.length <= 1}
                  onClick={() => handleRemoveTier(idx)}
                  className="h-[26px] px-2 rounded-[5px] border border-[var(--border-default)] text-[11px] text-[var(--ink-secondary)] hover:text-[var(--sla-breach-fg)] disabled:opacity-40"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Custom Fields */}
      <section className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
            Custom Fields
          </h3>
          <button
            type="button"
            onClick={handleAddField}
            className="h-[24px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--ink-secondary)]"
          >
            + Add Field
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {customFields.map((field) => (
            <div
              key={field.id}
              className="p-2 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col gap-1.5"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={`Field label ${field.id}`}
                  value={field.label}
                  onChange={(e) => handleUpdateField(field.id, { label: e.target.value })}
                  className="flex-1 min-w-0 h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
                />
                <select
                  aria-label={`Field type ${field.label}`}
                  value={field.type}
                  onChange={(e) => {
                    const nextType = e.target.value as CustomFieldType;
                    handleUpdateField(field.id, {
                      type: nextType,
                      options: nextType === 'single_select' ? field.options ?? ['Option 1'] : undefined,
                    });
                  }}
                  className="h-[28px] px-1.5 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] text-[var(--ink-primary)]"
                >
                  {FIELD_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 text-[11px] text-[var(--ink-secondary)] shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(field.archived)}
                    onChange={(e) =>
                      handleUpdateField(field.id, { archived: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  Archived
                </label>
              </div>
              {field.type === 'single_select' && (
                <input
                  type="text"
                  aria-label={`Options for ${field.label}`}
                  placeholder="Comma-separated options"
                  value={(field.options ?? []).join(', ')}
                  onChange={(e) =>
                    handleUpdateField(field.id, {
                      options: e.target.value
                        .split(',')
                        .map((o) => o.trim())
                        .filter(Boolean),
                    })
                  }
                  className="h-[26px] px-2 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] text-[var(--ink-primary)]"
                />
              )}
            </div>
          ))}
          {customFields.length === 0 && (
            <p className="text-[12px] text-[var(--ink-tertiary)]">No custom fields defined.</p>
          )}
        </div>
      </section>

      {/* Template Export & Archive */}
      <section className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
          Template &amp; Lifecycle
        </h3>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportBlueprint()}
            className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
          >
            Export Template (.blueprint.json)
          </button>

          {!confirmArchive ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmArchive(true)}
              className="h-[30px] px-3 rounded-[7px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] font-medium text-[var(--sla-breach-fg)]"
            >
              Archive Tracker
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-[11.5px] text-[var(--sla-breach-fg)]">Archive tracker?</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleArchiveTracker()}
                className="h-[28px] px-2.5 rounded-[6px] bg-[var(--sla-breach-fg)] text-white text-[11.5px] font-medium"
              >
                Confirm Archive
              </button>
              <button
                type="button"
                onClick={() => setConfirmArchive(false)}
                className="h-[28px] px-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] text-[var(--ink-secondary)]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {feedback && (
        <div
          className={[
            'px-3 py-2 rounded-[7px] border text-[12px]',
            feedback.kind === 'err'
              ? 'border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[var(--sla-breach-fg)]'
              : 'border-[var(--sla-ok-border)] bg-[var(--sla-ok-bg)] text-[var(--sla-ok-fg)]',
          ].join(' ')}
        >
          {feedback.text}
        </div>
      )}
    </ModalShell>
  );
}
