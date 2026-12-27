import { open } from '@tauri-apps/plugin-dialog';
import { useEffect, useState } from 'react';
import { instantiateBlueprint, parseBlueprint } from '../../core/blueprint-codec';
import { nowIsoInTz } from '../../core/datetime';
import {
  BLUEPRINT_PRESETS,
  INKS,
  createTrackerFromPreset,
  type PresetKey,
} from '../../core/presets';
import type { InkName } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { ModalShell } from './ModalShell';

export function NewTrackerModal() {
  const {
    activeModal,
    setActiveModal,
    settings,
    trackers,
    client,
    createTracker,
    switchRoute,
  } = useFolio();

  const isOpen = activeModal?.type === 'new_tracker';
  const [presetKey, setPresetKey] = useState<PresetKey>('office_sla');
  const [ink, setInk] = useState<InkName>('terracotta');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPresetKey('office_sla');
      setInk('terracotta');
      setName('');
      setErrorMsg(null);
      setBusy(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedPreset =
    BLUEPRINT_PRESETS.find((p) => p.key === presetKey) ?? BLUEPRINT_PRESETS[0];

  const handleClose = () => setActiveModal(null);

  const handleSelectPreset = (key: PresetKey) => {
    setPresetKey(key);
    const preset = BLUEPRINT_PRESETS.find((p) => p.key === key);
    if (preset) {
      setInk(preset.ink);
    }
  };

  const handleCreate = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const nowIso = nowIsoInTz(settings.calendar_config.iana_timezone);
      const tracker = createTrackerFromPreset(
        presetKey,
        name.trim() || selectedPreset.name,
        ink,
        nowIso
      );
      tracker.sort_order = trackers.length;
      await createTracker(tracker);
      switchRoute(tracker.id);
      handleClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create tracker.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportBlueprint = async () => {
    setErrorMsg(null);
    try {
      const picked = await open({
        multiple: false,
        title: 'Import Blueprint Template',
        filters: [{ name: 'Folio Blueprint', extensions: ['json'] }],
      });
      if (!picked || typeof picked !== 'string') return;
      setBusy(true);
      const raw = await client.readTextFile(picked);
      const parsed = parseBlueprint(raw);
      if (!parsed.ok) {
        setErrorMsg(parsed.error);
        return;
      }
      const nowIso = nowIsoInTz(settings.calendar_config.iana_timezone);
      const tracker = instantiateBlueprint(parsed.blueprint, nowIso);
      tracker.sort_order = trackers.length;
      await createTracker(tracker);
      switchRoute(tracker.id);
      handleClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not import blueprint.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title="New Tracker"
      subtitle="Start from a workflow blueprint or import a shared template."
      onClose={handleClose}
      width={500}
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleImportBlueprint()}
            className="h-[30px] px-2.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            Import .blueprint.json
          </button>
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
              onClick={() => void handleCreate()}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50 transition-colors duration-[110ms]"
            >
              {busy ? 'Creating...' : 'Create Tracker'}
            </button>
          </div>
        </>
      }
    >
      {/* Blueprint Picker */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
          Blueprint Preset
        </span>
        <div className="grid grid-cols-2 gap-2 max-[500px]:grid-cols-1">
          {BLUEPRINT_PRESETS.map((preset) => {
            const active = preset.key === presetKey;
            const inkDef = INKS.find((i) => i.key === preset.ink) ?? INKS[0];
            const dotColor = settings.theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
            return (
              <button
                key={preset.key}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPreset(preset.key)}
                className={[
                  'p-2.5 rounded-[9px] border text-left flex flex-col gap-1 transition-colors duration-[110ms]',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]',
                ].join(' ')}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                  <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
                    {preset.name}
                  </span>
                </span>
                <span className="text-[11px] leading-[15px] text-[var(--ink-secondary)]">
                  {preset.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tracker Name */}
      <label className="flex flex-col gap-1">
        <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
          Tracker Name
        </span>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleCreate();
            }
          }}
          placeholder={selectedPreset.name}
          className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)]"
        />
      </label>

      {/* Fountain Ink Picker */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
          Fountain Ink
        </span>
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
                  'h-[30px] px-2.5 rounded-[7px] border flex items-center gap-1.5 text-[12px] font-medium transition-colors duration-[110ms]',
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                ].join(' ')}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: hex }}
                  aria-hidden="true"
                />
                <span>{inkDef.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="px-3 py-2 rounded-[7px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] text-[var(--sla-breach-fg)]">
          {errorMsg}
        </div>
      )}
    </ModalShell>
  );
}
