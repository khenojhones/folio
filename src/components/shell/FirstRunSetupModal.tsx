import { useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { BLUEPRINT_PRESETS, INKS, type PresetKey } from '../../core/presets';
import type { ThemeMode } from '../../core/types';
import { useFolio } from '../../state/folio-store';

export function FirstRunSetupModal() {
  const {
    client,
    vaultInfo,
    settings,
    completeFirstRunSetup,
    refreshFromDisk,
    updateSettings,
  } = useFolio();

  const [selectedProfiles, setSelectedProfiles] = useState<PresetKey[]>(['office_sla']);
  const [operatorName, setOperatorName] = useState(settings.active_operator ?? '');
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [includeSamples, setIncludeSamples] = useState(false);
  const [vaultPathDisplay, setVaultPathDisplay] = useState(
    vaultInfo?.vault_path ?? 'Documents\\Folio_Vault'
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleProfile = (key: PresetKey) => {
    setSelectedProfiles((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSelectTheme = (next: ThemeMode) => {
    setTheme(next);
    void updateSettings('theme', next);
  };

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
      if (exists) {
        setBusy(true);
        try {
          await client.changeVaultFolder(picked, 'switch');
          await refreshFromDisk();
        } finally {
          setBusy(false);
        }
        return;
      }

      setBusy(true);
      try {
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

  const handleStart = async () => {
    if (selectedProfiles.length === 0) {
      setErrorMsg('Choose at least one starting tracker profile.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await completeFirstRunSetup({
        profiles: selectedProfiles,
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

  return (
    <div
      data-overlay="middle-modal"
      className="fixed inset-0 z-[var(--z-modal)] bg-[var(--backdrop)] backdrop-blur-[4px] flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-run-title"
        className="w-[520px] max-w-[92vw] max-h-[86vh] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="min-h-[56px] px-4 py-3 border-b border-[var(--border-subtle)] flex flex-col gap-0.5">
          <h2
            id="first-run-title"
            className="text-[15px] leading-[21px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)]"
          >
            Folio — 100% Private. Your records stay on this device.
          </h2>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            Pick starting workflows to set up your local workspace. Everything stays editable anytime.
          </p>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          {/* 2x2 Profile Cards */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
              Starting Profiles
            </span>
            <div className="grid grid-cols-2 gap-2 max-[500px]:grid-cols-1">
              {BLUEPRINT_PRESETS.map((preset) => {
                const active = selectedProfiles.includes(preset.key);
                const inkDef = INKS.find((i) => i.key === preset.ink) ?? INKS[0];
                const hex = theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => toggleProfile(preset.key)}
                    aria-pressed={active}
                    className={[
                      'p-3 rounded-[9px] border text-left flex flex-col gap-1 transition-all duration-[110ms]',
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--shadow-xs)]'
                        : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: hex }}
                          aria-hidden="true"
                        />
                        <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
                          {preset.name}
                        </span>
                      </span>
                      <span
                        className={[
                          'w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 text-[10px]',
                          active
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)]',
                        ].join(' ')}
                        aria-hidden="true"
                      >
                        {active && (
                          <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                            <path d="M3.5 8.5L6.5 11.5L12.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </span>
                    </div>
                    <span className="text-[11.5px] leading-[16px] text-[var(--ink-secondary)]">
                      {preset.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vault Folder Readout */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
              Vault Folder
            </span>
            <div className="flex items-center gap-2">
              <div
                className="flex-1 min-w-0 h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center font-mono text-[11px] text-[var(--ink-secondary)] truncate"
                title={vaultPathDisplay}
              >
                {vaultInfo?.vault_path ?? vaultPathDisplay}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleChangeFolder()}
                className="h-[32px] px-2.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)] shrink-0 disabled:opacity-50"
              >
                Change Folder...
              </button>
            </div>
          </div>

          {/* Operator Name + Theme Row */}
          <div className="grid grid-cols-[1fr_auto] gap-3 items-end max-[500px]:grid-cols-1">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                Your name (optional)
              </span>
              <input
                type="text"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                placeholder="e.g., Maria S."
                className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
                Appearance
              </span>
              <div className="h-[32px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center">
                <button
                  type="button"
                  onClick={() => handleSelectTheme('light')}
                  className={[
                    'h-full px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors duration-[110ms]',
                    theme === 'light'
                      ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--ink-tertiary)]',
                  ].join(' ')}
                >
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTheme('dark')}
                  className={[
                    'h-full px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors duration-[110ms]',
                    theme === 'dark'
                      ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--ink-tertiary)]',
                  ].join(' ')}
                >
                  Dark
                </button>
              </div>
            </div>
          </div>

          {/* Sample Items Checkbox (Unchecked by default) */}
          <label className="flex items-center gap-2 text-[12.5px] text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSamples}
              onChange={(e) => setIncludeSamples(e.target.checked)}
              className="w-4 h-4 rounded-[4px] accent-[var(--accent)]"
            />
            <span>Include a few sample items to explore</span>
          </label>

          {errorMsg && (
            <div className="px-3 py-2 rounded-[7px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] text-[var(--sla-breach-fg)]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="min-h-[52px] px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)]">
            No account required
          </span>
          <button
            type="button"
            disabled={busy || selectedProfiles.length === 0}
            onClick={() => void handleStart()}
            className="h-[32px] px-4 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-medium shadow-[var(--shadow-xs)] disabled:opacity-50 transition-colors duration-[110ms] active:scale-[0.98]"
          >
            {busy ? 'Setting up...' : 'Start Using Folio'}
          </button>
        </div>
      </div>
    </div>
  );
}
