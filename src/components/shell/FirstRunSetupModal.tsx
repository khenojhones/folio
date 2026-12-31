import { open } from '@tauri-apps/plugin-dialog';
import { useEffect, useMemo, useState } from 'react';
import { BLUEPRINT_PRESETS, DEFAULT_CALENDAR_CONFIG, type PresetKey } from '../../core/presets';
import type { CalendarConfig, ThemeMode, TraitFlags, TraitKey } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { FolioLogo } from '../shared/FolioLogo';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';
import { WorkspaceIcon } from '../shared/WorkspaceIcon';

type PurposeChoice = PresetKey | 'custom';
type WizardStep = 'purpose' | 'traits' | 'schedule' | 'personalize' | 'storage';

const WEEKDAYS: Array<{ day: number; label: string }> = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 7, label: 'Sun' },
];

const TRAIT_OPTIONS: Array<{ key: TraitKey; title: string; desc: string }> = [
  {
    key: 'pipeline',
    title: 'Stages & Board',
    desc: 'Move work across statuses and view a Kanban board.',
  },
  {
    key: 'sla',
    title: 'Working-Day Deadlines (SLA)',
    desc: 'Track 3-7-20 style turnarounds excluding weekends and holidays.',
  },
  {
    key: 'physical',
    title: 'Control Codes & Printable QR / Stubs',
    desc: 'Assign sequential codes, print claim stubs, and batch QR labels.',
  },
  {
    key: 'hierarchy',
    title: 'Sub-items & Checklists',
    desc: 'Break each entry into smaller checkable steps.',
  },
  {
    key: 'metrics',
    title: 'Effort Points',
    desc: 'Estimate workload with points and see live progress rollups.',
  },
];

const CUSTOM_DEFAULT_TRAITS: TraitFlags = {
  pipeline: true,
  sla: false,
  physical: false,
  hierarchy: true,
  metrics: false,
};

export interface FirstRunSetupModalProps {
  open?: boolean;
}

export function FirstRunSetupModal({ open: isOpen = true }: FirstRunSetupModalProps) {
  const {
    client,
    vaultInfo,
    settings,
    completeFirstRunSetup,
    refreshFromDisk,
    updateSettings,
  } = useFolio();
  const { mounted, exiting } = useAnimatedPresence(isOpen, 180);

  const [purpose, setPurpose] = useState<PurposeChoice>('office_sla');
  const [workspaceName, setWorkspaceName] = useState('Office WIP & 3-7-20 SLA');
  const [traits, setTraits] = useState<TraitFlags>(() => {
    const preset = BLUEPRINT_PRESETS.find((p) => p.key === 'office_sla');
    return preset ? { ...preset.traits } : { ...CUSTOM_DEFAULT_TRAITS };
  });
  const [calendar, setCalendar] = useState<CalendarConfig>(() => ({
    ...DEFAULT_CALENDAR_CONFIG,
    ...settings.calendar_config,
    work_days: [...(settings.calendar_config.work_days ?? DEFAULT_CALENDAR_CONFIG.work_days)],
    holidays: [...(settings.calendar_config.holidays ?? [])],
    lunch_break: settings.calendar_config.lunch_break
      ? { ...settings.calendar_config.lunch_break }
      : null,
  }));
  const [operatorName, setOperatorName] = useState(settings.active_operator ?? '');
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [includeSamples, setIncludeSamples] = useState(false);
  const [vaultPathDisplay, setVaultPathDisplay] = useState(
    vaultInfo?.vault_path ?? 'Documents\\Folio_Vault'
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (vaultInfo?.vault_path) {
      setVaultPathDisplay(vaultInfo.vault_path);
    }
  }, [vaultInfo?.vault_path]);

  useEffect(() => {
    if (!isOpen) return;
    const preset = BLUEPRINT_PRESETS.find((p) => p.key === 'office_sla');
    setPurpose('office_sla');
    setWorkspaceName('Office WIP & 3-7-20 SLA');
    setTraits(preset ? { ...preset.traits } : { ...CUSTOM_DEFAULT_TRAITS });
    setCalendar({
      ...DEFAULT_CALENDAR_CONFIG,
      ...settings.calendar_config,
      work_days: [...(settings.calendar_config.work_days ?? DEFAULT_CALENDAR_CONFIG.work_days)],
      holidays: [...(settings.calendar_config.holidays ?? [])],
      lunch_break: settings.calendar_config.lunch_break
        ? { ...settings.calendar_config.lunch_break }
        : null,
    });
    setOperatorName(settings.active_operator ?? '');
    setTheme(settings.theme);
    setIncludeSamples(false);
    setVaultPathDisplay(vaultInfo?.vault_path ?? 'Documents\\Folio_Vault');
    setStepIndex(0);
    setBusy(false);
    setErrorMsg(null);
  }, [isOpen]);

  const steps = useMemo<WizardStep[]>(
    () => [
      'purpose',
      'traits',
      ...(traits.sla ? (['schedule'] as const) : []),
      'personalize',
      'storage',
    ],
    [traits.sla]
  );

  const safeStepIndex = Math.min(stepIndex, steps.length - 1);
  const currentStep = steps[safeStepIndex];
  const progressPct = Math.round(((safeStepIndex + 1) / steps.length) * 100);

  const selectPurpose = (choice: PurposeChoice) => {
    setPurpose(choice);
    if (choice === 'custom') {
      setWorkspaceName('My Workspace');
      setTraits({ ...CUSTOM_DEFAULT_TRAITS });
      return;
    }
    const preset = BLUEPRINT_PRESETS.find((p) => p.key === choice);
    if (preset) {
      setWorkspaceName(preset.name);
      setTraits({ ...preset.traits });
    }
  };

  const toggleTrait = (key: TraitKey) => {
    setTraits((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleWorkDay = (day: number) => {
    setCalendar((prev) => {
      const exists = prev.work_days.includes(day);
      const next = exists ? prev.work_days.filter((d) => d !== day) : [...prev.work_days, day];
      if (next.length === 0) return prev;
      return { ...prev, work_days: next.sort((a, b) => a - b) };
    });
  };

  const handleSelectTheme = (next: ThemeMode) => {
    setTheme(next);
    void updateSettings('theme', next);
  };

  const sidebarPreview = useMemo(() => {
    const preset = purpose === 'custom' ? null : BLUEPRINT_PRESETS.find((p) => p.key === purpose);
    const plural = preset?.vocabulary.itemPlural ?? 'Items';
    const pages = ["Today's Briefing", `All ${plural}`];
    if (traits.pipeline) pages.push('Board');
    if (traits.sla) pages.push('Deadlines');
    if (traits.physical) pages.push('Codes & Print');
    pages.push('Completed');
    return pages;
  }, [purpose, traits]);

  const handleChangeFolder = async () => {
    setErrorMsg(null);
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        title: 'Choose Folio Vault Folder',
      });
      if (!picked || typeof picked !== 'string') return;

      const exists = await client.checkVaultExists(picked);
      setBusy(true);
      try {
        if (exists) {
          const info = await client.changeVaultFolder(picked, 'switch');
          setVaultPathDisplay(info.vault_path);
          await refreshFromDisk({ syncLock: true });
          return;
        }
        const info = await client.changeVaultFolder(picked, 'move');
        setVaultPathDisplay(info.vault_path);
        await refreshFromDisk();
      } finally {
        setBusy(false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not change vault folder.');
    }
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (currentStep === 'purpose' && !workspaceName.trim()) {
      setErrorMsg('Give your workspace a short name.');
      return;
    }
    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  };

  const handleBack = () => {
    setErrorMsg(null);
    setStepIndex((i) => Math.max(0, i - 1));
  };

  const handleFinish = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await completeFirstRunSetup({
        preset: purpose,
        workspaceName: workspaceName.trim() || 'My Workspace',
        traits,
        calendarConfig: traits.sla ? calendar : undefined,
        operatorName,
        theme,
        includeSamples,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to finish setup.');
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !busy && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (safeStepIndex < steps.length - 1) handleNext();
      else void handleFinish();
    }
  };

  if (!mounted) return null;

  return (
    <div
      data-overlay="onboarding-wizard"
      data-exiting={exiting ? 'true' : 'false'}
      onKeyDown={handleKeyDown}
      className={[
        'fixed inset-x-0 bottom-0 top-[36px] z-[var(--z-modal)] bg-[var(--bg-canvas)] flex flex-col overflow-hidden',
        exiting ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in',
      ].join(' ')}
    >
      {/* Slim Top Progress Track */}
      <div className="h-[2px] w-full bg-[var(--border-default)] shrink-0">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-[220ms] ease-[var(--ease-out-expo)]"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Centered Single-Question Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center px-6 py-10">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-heading"
          className="w-full max-w-[540px] flex flex-col gap-6"
        >
          <div key={currentStep} className="animate-view-in flex flex-col gap-5">
          <div className="flex items-center gap-2.5">
            {currentStep === 'purpose' && <FolioLogo size={24} theme={theme} />}
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--ink-tertiary)]">
              Step {safeStepIndex + 1} of {steps.length}
            </span>
          </div>

          {currentStep === 'purpose' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <h1
                  id="onboarding-heading"
                  className="text-[24px] leading-[30px] font-semibold tracking-[-0.028em] text-[var(--ink-primary)]"
                >
                  What will you use Folio for?
                </h1>
                <p className="text-[13.5px] leading-[20px] text-[var(--ink-secondary)]">
                  Folio adapts to one focused workflow. You can tweak tools or add another workspace later in Settings.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                {BLUEPRINT_PRESETS.map((preset) => {
                  const active = purpose === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectPurpose(preset.key)}
                      className={[
                        'w-full px-4 py-3 rounded-[10px] border text-left flex items-start gap-3 transition-all duration-[110ms]',
                        active
                          ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-surface)]/70 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'mt-0.5 w-7 h-7 rounded-[7px] flex items-center justify-center shrink-0',
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]',
                        ].join(' ')}
                      >
                        <WorkspaceIcon iconKey={preset.icon_key} size={15} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-semibold text-[var(--ink-primary)]">
                          {preset.name}
                        </span>
                        <span className="block text-[12px] leading-[17px] text-[var(--ink-secondary)] mt-0.5">
                          {preset.description}
                        </span>
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-pressed={purpose === 'custom'}
                  onClick={() => selectPurpose('custom')}
                  className={[
                    'w-full px-4 py-3 rounded-[10px] border text-left flex items-start gap-3 transition-all duration-[110ms]',
                    purpose === 'custom'
                      ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)]/70 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'mt-0.5 w-7 h-7 rounded-[7px] flex items-center justify-center shrink-0',
                      purpose === 'custom'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]',
                    ].join(' ')}
                  >
                    <WorkspaceIcon iconKey="layers" size={15} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      Custom Workspace
                    </span>
                    <span className="block text-[12px] leading-[17px] text-[var(--ink-secondary)] mt-0.5">
                      Start blank and pick only the exact tools you need in the next step.
                    </span>
                  </span>
                </button>
              </div>

              <label className="flex flex-col gap-1.5 pt-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Workspace Name
                </span>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="e.g., Permits Desk, Backend Work, Mail Log"
                  className="h-[38px] px-3 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[13.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-ring)]"
                />
              </label>
            </div>
          )}

          {currentStep === 'traits' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <h1
                  id="onboarding-heading"
                  className="text-[24px] leading-[30px] font-semibold tracking-[-0.028em] text-[var(--ink-primary)]"
                >
                  Which tools should be active?
                </h1>
                <p className="text-[13.5px] leading-[20px] text-[var(--ink-secondary)]">
                  Disabled tools stay completely hidden so your screen stays calm and uncluttered.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                {TRAIT_OPTIONS.map((opt) => {
                  const enabled = traits[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => toggleTrait(opt.key)}
                      className={[
                        'w-full px-4 py-3 rounded-[10px] border text-left flex items-center justify-between gap-4 transition-all duration-[110ms]',
                        enabled
                          ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-surface)]/65 hover:border-[var(--border-strong)]',
                      ].join(' ')}
                    >
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-semibold text-[var(--ink-primary)]">
                          {opt.title}
                        </span>
                        <span className="block text-[12px] text-[var(--ink-secondary)] mt-0.5">
                          {opt.desc}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={[
                          'w-9 h-5 rounded-full p-[2px] transition-colors duration-[140ms] shrink-0 flex items-center',
                          enabled ? 'bg-[var(--accent)] justify-end' : 'bg-[var(--border-strong)] justify-start',
                        ].join(' ')}
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-[var(--shadow-xs)]" />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="px-3.5 py-2.5 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12px] text-[var(--ink-secondary)]">
                <span className="font-semibold text-[var(--ink-primary)]">Your sidebar pages:</span>{' '}
                {sidebarPreview.join(' · ')}
              </div>
            </div>
          )}

          {currentStep === 'schedule' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <h1
                  id="onboarding-heading"
                  className="text-[24px] leading-[30px] font-semibold tracking-[-0.028em] text-[var(--ink-primary)]"
                >
                  What are your working hours?
                </h1>
                <p className="text-[13.5px] leading-[20px] text-[var(--ink-secondary)]">
                  Turnaround deadlines count only inside these hours. You can add holidays and suspensions anytime.
                </p>
              </div>

              <div className="p-4 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                    Working Days
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((wd) => {
                      const active = calendar.work_days.includes(wd.day);
                      return (
                        <button
                          key={wd.day}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleWorkDay(wd.day)}
                          className={[
                            'h-[32px] px-3 rounded-[7px] border text-[12.5px] font-medium transition-colors duration-[110ms]',
                            active
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--ink-secondary)]',
                          ].join(' ')}
                        >
                          {wd.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                      Start Time
                    </span>
                    <input
                      type="time"
                      value={calendar.work_start}
                      onChange={(e) => setCalendar((prev) => ({ ...prev, work_start: e.target.value }))}
                      className="h-[34px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12.5px] text-[var(--ink-primary)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                      End Time
                    </span>
                    <input
                      type="time"
                      value={calendar.work_end}
                      onChange={(e) => setCalendar((prev) => ({ ...prev, work_end: e.target.value }))}
                      className="h-[34px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12.5px] text-[var(--ink-primary)]"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 text-[13px] text-[var(--ink-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={calendar.lunch_break !== null}
                    onChange={(e) =>
                      setCalendar((prev) => ({
                        ...prev,
                        lunch_break: e.target.checked ? { start: '12:00', end: '13:00' } : null,
                      }))
                    }
                    className="w-4 h-4 rounded-[4px] accent-[var(--accent)]"
                  />
                  <span>Exclude 12:00 – 13:00 lunch break</span>
                </label>
              </div>

              <p className="text-[12px] text-[var(--ink-tertiary)]">
                Default turnaround tiers: Simple (3d), Complex (7d), Highly Technical (20d). Editable anytime in Workspace Settings.
              </p>
            </div>
          )}

          {currentStep === 'personalize' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <h1
                  id="onboarding-heading"
                  className="text-[24px] leading-[30px] font-semibold tracking-[-0.028em] text-[var(--ink-primary)]"
                >
                  Make it yours
                </h1>
                <p className="text-[13.5px] leading-[20px] text-[var(--ink-secondary)]">
                  No account required — your name is only stamped locally on history logs and printed slips.
                </p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Your Name (optional)
                </span>
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  placeholder="e.g., Maria S."
                  className="h-[38px] px-3 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[13.5px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-ring)]"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Appearance
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { mode: 'light', label: 'Warm Light', desc: 'Archival vellum paper' },
                    { mode: 'dark', label: 'Obsidian Dark', desc: 'Low-glare studio desk' },
                  ] as const).map((opt) => {
                    const active = theme === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectTheme(opt.mode)}
                        className={[
                          'px-4 py-3 rounded-[10px] border text-left transition-all duration-[110ms]',
                          active
                            ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]'
                            : 'border-[var(--border-default)] bg-[var(--bg-surface)]/70 hover:border-[var(--border-strong)]',
                        ].join(' ')}
                      >
                        <span className="block text-[13.5px] font-semibold text-[var(--ink-primary)]">
                          {opt.label}
                        </span>
                        <span className="block text-[12px] text-[var(--ink-secondary)] mt-0.5">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-[13px] text-[var(--ink-secondary)] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={includeSamples}
                  onChange={(e) => setIncludeSamples(e.target.checked)}
                  className="w-4 h-4 rounded-[4px] accent-[var(--accent)]"
                />
                <span>Include a sample item to explore</span>
              </label>
            </div>
          )}

          {currentStep === 'storage' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <h1
                  id="onboarding-heading"
                  className="text-[24px] leading-[30px] font-semibold tracking-[-0.028em] text-[var(--ink-primary)]"
                >
                  Your records stay on this device
                </h1>
                <p className="text-[13.5px] leading-[20px] text-[var(--ink-secondary)]">
                  Folio saves everything locally with zero cloud sync or external network requests. Pick a folder or use the default vault.
                </p>
              </div>

              <div className="p-4 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col gap-3">
                <span className="text-[11px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                  Local Vault Folder
                </span>
                <div className="flex items-center gap-2">
                  <div
                    className="flex-1 min-w-0 h-[36px] px-3 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center font-mono text-[11.5px] text-[var(--ink-secondary)] truncate"
                    title={vaultInfo?.vault_path ?? vaultPathDisplay}
                  >
                    {vaultInfo?.vault_path ?? vaultPathDisplay}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleChangeFolder()}
                    className="h-[36px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--ink-primary)] shrink-0 disabled:opacity-50"
                  >
                    Change Folder...
                  </button>
                </div>
                <p className="text-[12px] text-[var(--ink-tertiary)]">
                  Ready to launch <strong className="font-semibold text-[var(--ink-primary)]">{workspaceName.trim() || 'My Workspace'}</strong>.
                </p>
              </div>
            </div>
          )}
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-[8px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12.5px] text-[var(--sla-breach-fg)]">
              {errorMsg}
            </div>
          )}

          {/* Footer Navigation */}
          <div className="pt-4 border-t border-[var(--border-default)] flex items-center justify-between gap-3">
            <div>
              {safeStepIndex > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBack}
                  className="h-[36px] px-4 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[13px] font-medium text-[var(--ink-primary)] disabled:opacity-50"
                >
                  Back
                </button>
              ) : (
                <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
                  100% offline
                </span>
              )}
            </div>

            {safeStepIndex < steps.length - 1 ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleNext}
                className="h-[36px] px-5 rounded-[8px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-medium shadow-[var(--shadow-xs)] transition-colors duration-[110ms] active:scale-[0.98]"
              >
                Continue
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFinish()}
                className="h-[36px] px-5 rounded-[8px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50 transition-colors duration-[110ms] active:scale-[0.98]"
              >
                {busy ? 'Setting up...' : 'Open My Workspace'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
