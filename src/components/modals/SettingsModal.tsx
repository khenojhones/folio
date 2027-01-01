import { open, save } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useState } from 'react';
import { instantiateBlueprint, parseBlueprint } from '../../core/blueprint-codec';
import { nowIsoInTz } from '../../core/datetime';
import { resolvePatchSinceMs } from '../../core/patch-codec';
import type {
  Item,
  PatchImportResult,
  PatchWindow,
  StorageDiagnostics,
  Tracker,
} from '../../core/types';
import { useFolio, type SettingsTab } from '../../state/folio-store';
import { ModalShell } from './ModalShell';

const TABS: Array<{ key: SettingsTab; label: string }> = [
  { key: 'general', label: 'General' },
  { key: 'vault', label: 'Vault & Backups' },
  { key: 'shared_desk', label: 'Shared Desk' },
  { key: 'calendar', label: 'Working Calendar' },
  { key: 'privacy', label: 'Privacy Lock' },
  { key: 'trash', label: 'Trash & Maintenance' },
];

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatErr(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export function SettingsModal() {
  const {
    activeModal,
    setActiveModal,
    settings,
    vaultInfo,
    trackers,
    activeTracker,
    client,
    updateSettings,
    setActiveOperator,
    createTracker,
    restoreTracker,
    restoreItems,
    refreshFromDisk,
    lockApp,
  } = useFolio();

  const isOpen = activeModal?.type === 'app_settings';
  const requestedTab = activeModal?.type === 'app_settings' ? activeModal.tab : undefined;

  const [tab, setTab] = useState<SettingsTab>('general');
  const [hotkeyInput, setHotkeyInput] = useState(settings.global_hotkey);
  const [newOperator, setNewOperator] = useState('');

  // Vault & Backups state
  const [pendingVaultPath, setPendingVaultPath] = useState<string | null>(null);
  const [folioPassphrase, setFolioPassphrase] = useState('');
  const [patchWindow, setPatchWindow] = useState<PatchWindow>('since_last');
  const [patchResult, setPatchResult] = useState<PatchImportResult | null>(null);

  // Privacy Lock state
  const [lockPin, setLockPin] = useState('');
  const [lockConfirm, setLockConfirm] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(settings.local_lock.auto_lock_minutes);

  // Trash & Maintenance state
  const [deletedTrackers, setDeletedTrackers] = useState<Tracker[]>([]);
  const [deletedItems, setDeletedItems] = useState<Item[]>([]);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<StorageDiagnostics | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(requestedTab ?? 'general');
    setHotkeyInput(settings.global_hotkey);
    setAutoLockMinutes(settings.local_lock.auto_lock_minutes);
    setPendingVaultPath(null);
    setFeedback(null);
    setPatchResult(null);
    setLockPin('');
    setLockConfirm('');
    setBusy(false);
  }, [isOpen, requestedTab, settings.global_hotkey, settings.local_lock.auto_lock_minutes]);

  const loadTrash = useCallback(async () => {
    const allTrackers = await client.listTrackers(true);
    setDeletedTrackers(allTrackers.filter((t) => t.deleted_at !== null));

    const trashed: Item[] = [];
    for (const t of allTrackers) {
      const list = await client.listItems(t.id, true, true);
      for (const item of list) {
        if (item.deleted_at !== null) trashed.push(item);
      }
    }
    setDeletedItems(trashed);
  }, [client]);

  useEffect(() => {
    if (isOpen && tab === 'trash') {
      void loadTrash();
    }
  }, [isOpen, tab, loadTrash]);

  const handleClose = () => setActiveModal(null);

  const runAction = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await fn();
      if (msg) setFeedback({ kind: 'ok', text: msg });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Action failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApplyHotkey = () =>
    runAction(async () => {
      const trimmed = hotkeyInput.trim();
      if (!trimmed) throw new Error('Enter a valid hotkey combination.');
      await client.setGlobalHotkey(trimmed);
      await refreshFromDisk();
      return `Global hotkey updated to ${trimmed}.`;
    });

  const handlePickNewVaultFolder = async () => {
    setFeedback(null);
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        title: 'Choose New Folio Vault Folder',
      });
      if (!picked || typeof picked !== 'string') return;
      setPendingVaultPath(picked);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatErr(err, 'Could not open folder picker.'),
      });
    }
  };

  const handleConfirmVaultChange = (mode: 'move' | 'switch') =>
    runAction(async () => {
      if (!pendingVaultPath) return;
      const target = pendingVaultPath;
      await client.changeVaultFolder(target, mode);
      setPendingVaultPath(null);
      await refreshFromDisk();
      return mode === 'move'
        ? `Moved vault to ${target}.`
        : `Switched vault to ${target}.`;
    });

  const handleExportFolio = () =>
    runAction(async () => {
      const dest = await save({
        defaultPath: 'folio-backup.folio',
        title: 'Export .folio Archive',
        filters: [{ name: 'Folio Archive', extensions: ['folio'] }],
      });
      if (!dest) return;
      await client.exportFolioArchive(dest, folioPassphrase.trim() || undefined);
      return `Exported archive to ${dest}.`;
    });

  const handleImportFolio = () =>
    runAction(async () => {
      const src = await open({
        multiple: false,
        title: 'Import .folio Archive',
        filters: [{ name: 'Folio Archive', extensions: ['folio'] }],
      });
      if (!src || typeof src !== 'string') return;
      await client.importFolioArchive(src, folioPassphrase.trim() || undefined);
      await refreshFromDisk({ syncLock: true });
      return 'Archive restored safely.';
    });

  const handleExportPatch = () =>
    runAction(async () => {
      const dest = await save({
        defaultPath: 'changes.folio-patch',
        title: 'Export .folio-patch',
        filters: [{ name: 'Folio Patch', extensions: ['folio-patch', 'json'] }],
      });
      if (!dest) return;
      const sinceMs = resolvePatchSinceMs(
        patchWindow,
        settings.last_patch_export_at,
        Date.now()
      );
      await client.exportPatchFile(dest, sinceMs);
      const nowIso = nowIsoInTz(settings.calendar_config.iana_timezone);
      await updateSettings('last_patch_export_at', nowIso);
      return `Exported patch to ${dest}.`;
    });

  const handleImportPatch = () =>
    runAction(async () => {
      const src = await open({
        multiple: false,
        title: 'Import .folio-patch',
        filters: [{ name: 'Folio Patch', extensions: ['folio-patch', 'json'] }],
      });
      if (!src || typeof src !== 'string') return;
      const result = await client.importPatchFile(src);
      setPatchResult(result);
      await refreshFromDisk();
      return `Merged ${result.itemsUpserted} items and ${result.eventsInserted} events.`;
    });

  const handleImportBlueprint = () =>
    runAction(async () => {
      const src = await open({
        multiple: false,
        title: 'Import .blueprint.json',
        filters: [{ name: 'Folio Blueprint', extensions: ['json'] }],
      });
      if (!src || typeof src !== 'string') return;
      const raw = await client.readTextFile(src);
      const parsed = parseBlueprint(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      const nowIso = nowIsoInTz(settings.calendar_config.iana_timezone);
      const tracker = instantiateBlueprint(parsed.blueprint, nowIso);
      tracker.sort_order = trackers.length;
      await createTracker(tracker);
      return `Imported tracker template "${tracker.name}".`;
    });

  const handleAddOperator = () =>
    runAction(async () => {
      const trimmed = newOperator.trim();
      if (!trimmed) return;
      const nextList = settings.operator_list.includes(trimmed)
        ? settings.operator_list
        : [...settings.operator_list, trimmed];
      await updateSettings('operator_list', nextList);
      if (!settings.active_operator) {
        await setActiveOperator(trimmed);
      }
      setNewOperator('');
    });

  const handleRemoveOperator = (name: string) =>
    runAction(async () => {
      const nextList = settings.operator_list.filter((n) => n !== name);
      await updateSettings('operator_list', nextList);
      if (settings.active_operator === name) {
        await updateSettings('active_operator', nextList[0] ?? null);
      }
    });

  const handleEnableLock = () =>
    runAction(async () => {
      if (lockPin.trim().length < 4) {
        throw new Error('Use a PIN or passphrase with at least 4 characters.');
      }
      if (lockPin !== lockConfirm) {
        throw new Error('PIN / passphrase confirmation does not match.');
      }
      const mins = Math.max(1, Number(autoLockMinutes) || 15);
      await client.setLocalLock(lockPin, mins);
      await refreshFromDisk();
      setLockPin('');
      setLockConfirm('');
      return 'Local Lock enabled.';
    });

  const handleClearLock = () =>
    runAction(async () => {
      await client.clearLocalLock();
      await refreshFromDisk();
      return 'Local Lock removed.';
    });

  const handleEmptyTrash = () =>
    runAction(async () => {
      const cutoff = Date.now() - 30 * 86_400_000;
      const count = await client.purgeTrashOlderThan(cutoff);
      await loadTrash();
      return `Purged ${count} old record${count === 1 ? '' : 's'} from Trash.`;
    });

  const handleToggleDiagnostics = async () => {
    const next = !showDiagnostics;
    setShowDiagnostics(next);
    if (next && !diagnostics) {
      try {
        const info = await client.getStorageDiagnostics();
        setDiagnostics(info);
      } catch (err) {
        setFeedback({
          kind: 'err',
          text: formatErr(err, 'Could not load storage diagnostics.'),
        });
      }
    }
  };

  const cal = settings.calendar_config;
  const calDays = cal.work_days
    .map((d) => WEEKDAY_NAMES[d - 1])
    .filter(Boolean)
    .join(', ');

  return (
    <ModalShell
      open={isOpen}
      title="Settings"
      subtitle="Saved on this device. No account or cloud sync required."
      onClose={handleClose}
      width={660}
      height={560}
      bodyClassName="flex-1 min-h-0 overflow-hidden flex flex-col"
      footer={
        <>
          <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)]">
            Folio v1.3.0
          </span>
          <button
            type="button"
            onClick={handleClose}
            className="h-[30px] px-3.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
          >
            Close
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[172px_1fr] flex-1 min-h-0 max-[620px]:flex max-[620px]:flex-col">
        {/* Left Navigation Sidebar */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="p-3 border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 overflow-y-auto flex flex-col gap-0.5 max-[620px]:flex-row max-[620px]:flex-wrap max-[620px]:border-r-0 max-[620px]:border-b max-[620px]:p-2.5 max-[620px]:shrink-0"
        >
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(t.key);
                  setFeedback(null);
                }}
                className={[
                  'h-[32px] px-2.5 rounded-[7px] text-left text-[12px] font-medium transition-colors duration-[110ms] flex items-center gap-2',
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]',
                ].join(' ')}
              >
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Content Pane */}
        <div className="min-w-0 flex-1 overflow-y-auto p-4 flex flex-col gap-3">

      {/* Tab 1: General */}
      {tab === 'general' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">Theme</div>
              <div className="text-[11.5px] text-[var(--ink-tertiary)]">
                Warm vellum light or obsidian dark studio.
              </div>
            </div>
            <div className="h-[30px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex">
              {(['light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void updateSettings('theme', mode)}
                  className={[
                    'px-2.5 rounded-[5px] text-[11.5px] font-medium capitalize',
                    settings.theme === mode
                      ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--ink-tertiary)]',
                  ].join(' ')}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                Row Density
              </div>
              <div className="text-[11.5px] text-[var(--ink-tertiary)]">
                Compact (38px) or Airy (44px) table rows.
              </div>
            </div>
            <div className="h-[30px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex">
              {(['compact', 'airy'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void updateSettings('density', mode)}
                  className={[
                    'px-2.5 rounded-[5px] text-[11.5px] font-medium capitalize transition-colors duration-[110ms]',
                    settings.density === mode
                      ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--ink-tertiary)]',
                  ].join(' ')}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                Font Size
              </div>
              <div className="text-[11.5px] text-[var(--ink-tertiary)]">
                Scale interface text for comfortable reading.
              </div>
            </div>
            <div className="h-[30px] p-[2px] rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex">
              {([
                { key: 'sm', label: 'Small' },
                { key: 'md', label: 'Default' },
                { key: 'lg', label: 'Large' },
                { key: 'xl', label: 'XL' },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={settings.font_size === opt.key}
                  onClick={() => void updateSettings('font_size', opt.key)}
                  className={[
                    'px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors duration-[110ms]',
                    settings.font_size === opt.key
                      ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--ink-tertiary)]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Workspaces
                </div>
                <div className="text-[11.5px] text-[var(--ink-tertiary)]">
                  {trackers.length <= 1
                    ? 'Single-workspace mode is active. Add a second workspace to enable switching.'
                    : `${trackers.length} workspaces active. Switch from the top of the sidebar.`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal({ type: 'new_tracker' })}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-primary)] shrink-0"
              >
                Add Workspace...
              </button>
            </div>
            {trackers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {trackers.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveModal({ type: 'tracker_settings', trackerId: t.id })}
                    className="h-[24px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1 pt-2 border-t border-[var(--border-subtle)]">
            <label className="text-[12.5px] font-medium text-[var(--ink-primary)]" htmlFor="hotkey-input">
              Global Quick-Capture Hotkey
            </label>
            <div className="flex items-center gap-2">
              <input
                id="hotkey-input"
                type="text"
                value={hotkeyInput}
                onChange={(e) => setHotkeyInput(e.target.value)}
                className="flex-1 h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] text-[var(--ink-primary)]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyHotkey()}
                className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Apply Hotkey
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Vault & Backups */}
      {tab === 'vault' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Vault Folder
            </span>
            <div className="h-[32px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center font-mono text-[11px] text-[var(--ink-secondary)] truncate">
              {vaultInfo?.vault_path ?? 'Loading...'}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction(() => client.openVaultFolder())}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Open Folder
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePickNewVaultFolder()}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Change Vault Folder
              </button>
            </div>

            {pendingVaultPath && (
              <div className="p-2.5 rounded-[8px] border border-[var(--accent)] bg-[var(--accent-soft)] flex flex-col gap-2">
                <div className="text-[12px] text-[var(--ink-primary)]">
                  Target folder: <span className="font-mono text-[11px]">{pendingVaultPath}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmVaultChange('move')}
                    className="h-[28px] px-2.5 rounded-[6px] bg-[var(--accent)] text-white text-[11.5px] font-medium"
                  >
                    Move my current vault there
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmVaultChange('switch')}
                    className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] font-medium text-[var(--ink-primary)]"
                  >
                    Open / start a vault at that folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingVaultPath(null)}
                    className="h-[28px] px-2 rounded-[6px] text-[11.5px] text-[var(--ink-secondary)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Full Backups (.folio)
            </span>
            <input
              type="password"
              value={folioPassphrase}
              onChange={(e) => setFolioPassphrase(e.target.value)}
              placeholder="Optional passphrase for encryption / unlock"
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
            />
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExportFolio()}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Export .folio
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleImportFolio()}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Import .folio
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Delta Patch (.folio-patch) &amp; Templates
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                aria-label="Patch export window"
                value={patchWindow}
                onChange={(e) => setPatchWindow(e.target.value as PatchWindow)}
                className="h-[28px] px-2 rounded-[6px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] text-[var(--ink-primary)]"
              >
                <option value="since_last">Since last export</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="all">All records</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExportPatch()}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Export .folio-patch
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleImportPatch()}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Import .folio-patch
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleImportBlueprint()}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                Import .blueprint.json
              </button>
            </div>
            {patchResult && patchResult.codeCollisions.length > 0 && (
              <div className="p-2 rounded-[7px] border border-[var(--sla-warn-border)] bg-[var(--sla-warn-bg)] text-[11.5px] text-[var(--sla-warn-fg)]">
                Warning: {patchResult.codeCollisions.length} duplicate control{' '}
                {patchResult.codeCollisions.length === 1 ? 'code' : 'codes'} detected (
                {patchResult.codeCollisions.map((c) => c.code).join(', ')}). Both records were
                kept.
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Reports &amp; Exports
            </span>
            <p className="text-[12px] text-[var(--ink-secondary)]">
              Export editable Excel spreadsheets with custom columns or offline HTML reports.
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={!activeTracker && trackers.length === 0}
                onClick={() =>
                  setActiveModal({
                    type: 'excel_export',
                    trackerId: activeTracker?.id,
                  })
                }
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)] disabled:opacity-50"
              >
                Export Excel (.xlsx)...
              </button>
              <button
                type="button"
                disabled={!activeTracker && trackers.length === 0}
                onClick={() =>
                  setActiveModal({
                    type: 'html_report',
                    trackerId: activeTracker?.id,
                  })
                }
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)] disabled:opacity-50"
              >
                Export HTML Report...
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Shared Desk */}
      {tab === 'shared_desk' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="p-3 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
                Active Staff
              </div>
              <div className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
                {settings.active_operator || 'Not set'}
              </div>
              <div className="text-[11.5px] text-[var(--ink-tertiary)]">
                Stamps activity logs and printed claim stubs with who is on duty.
              </div>
            </div>
            {settings.active_operator && (
              <button
                type="button"
                onClick={() => void setActiveOperator('')}
                className="h-[28px] px-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
              Desk Staff
            </span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newOperator}
                onChange={(e) => setNewOperator(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddOperator();
                  }
                }}
                placeholder="Add staff member name..."
                className="flex-1 h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAddOperator()}
                className="h-[30px] px-3 rounded-[7px] bg-[var(--accent)] text-white text-[12px] font-medium"
              >
                Add
              </button>
            </div>
            <div className="flex flex-col gap-1">
              {settings.operator_list.map((op) => {
                const isActive = settings.active_operator === op;
                return (
                  <div
                    key={op}
                    className={[
                      'h-[34px] px-2.5 rounded-[6px] border flex items-center justify-between gap-2 text-[12.5px] transition-colors duration-[110ms]',
                      isActive
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => void setActiveOperator(op)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2 text-[var(--ink-primary)]"
                    >
                      <span className="truncate font-medium">{op}</span>
                      {isActive && (
                        <span className="text-[10.5px] font-medium text-[var(--accent)] shrink-0">
                          Active
                        </span>
                      )}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => void setActiveOperator(op)}
                          className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                        >
                          Set active
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveOperator(op)}
                        className="text-[11px] text-[var(--ink-tertiary)] hover:text-[var(--sla-breach-fg)]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
              {settings.operator_list.length === 0 && (
                <p className="text-[12px] text-[var(--ink-tertiary)]">No staff members added yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Working Calendar */}
      {tab === 'calendar' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="p-3 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-subtle)] flex flex-col gap-1.5 text-[12px]">
            <div>
              <span className="text-[var(--ink-tertiary)]">Timezone: </span>
              <span className="font-mono text-[var(--ink-primary)]">{cal.iana_timezone}</span>
            </div>
            <div>
              <span className="text-[var(--ink-tertiary)]">Working days: </span>
              <span className="text-[var(--ink-primary)]">{calDays || 'None'}</span>
            </div>
            <div>
              <span className="text-[var(--ink-tertiary)]">Hours: </span>
              <span className="font-mono tabular-nums text-[var(--ink-primary)]">
                {cal.work_start} – {cal.work_end}
              </span>
              {cal.lunch_break && (
                <span className="text-[var(--ink-secondary)]">
                  {' '}
                  (lunch {cal.lunch_break.start}–{cal.lunch_break.end})
                </span>
              )}
            </div>
            <div>
              <span className="text-[var(--ink-tertiary)]">Holidays / suspensions: </span>
              <span className="font-mono tabular-nums text-[var(--ink-primary)]">
                {cal.holidays.length}
              </span>
            </div>
          </div>
          <div>
            <button
              type="button"
              onClick={() => setActiveModal({ type: 'working_calendar' })}
              className="h-[30px] px-3.5 rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium"
            >
              Open Working Calendar
            </button>
          </div>
        </div>
      )}

      {/* Tab 5: Privacy Lock */}
      {tab === 'privacy' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="p-3 rounded-[8px] border border-[var(--sla-warn-border)] bg-[var(--sla-warn-bg)] text-[12px] leading-[17px] text-[var(--sla-warn-fg)]">
            <strong>Notice:</strong> Local Lock is a casual screen lock over plain storage —{' '}
            <strong>NOT disk encryption</strong>. Use encrypted <code>.folio</code> exports for
            file confidentiality.
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px] text-[var(--ink-secondary)]">
                New PIN / Passphrase
              </span>
              <input
                type="password"
                value={lockPin}
                onChange={(e) => setLockPin(e.target.value)}
                className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11.5px] text-[var(--ink-secondary)]">Confirm</span>
              <input
                type="password"
                value={lockConfirm}
                onChange={(e) => setLockConfirm(e.target.value)}
                className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[12px] text-[var(--ink-primary)]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 max-w-[200px]">
            <span className="text-[11.5px] text-[var(--ink-secondary)]">
              Auto-lock (minutes)
            </span>
            <input
              type="number"
              min={1}
              value={autoLockMinutes}
              onChange={(e) => setAutoLockMinutes(Math.max(1, Number(e.target.value) || 1))}
              className="h-[30px] px-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[12px] tabular-nums text-[var(--ink-primary)]"
            />
          </label>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnableLock()}
              className="h-[30px] px-3 rounded-[7px] bg-[var(--accent)] text-white text-[12px] font-medium"
            >
              {settings.local_lock.enabled ? 'Update Local Lock' : 'Enable Local Lock'}
            </button>
            {settings.local_lock.enabled && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    lockApp();
                    handleClose();
                  }}
                  className="h-[30px] px-3 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-primary)]"
                >
                  Lock Now
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClearLock()}
                  className="h-[30px] px-3 rounded-[7px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] font-medium text-[var(--sla-breach-fg)]"
                >
                  Disable Local Lock
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Trash & Maintenance */}
      {tab === 'trash' && (
        <div role="tabpanel" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[12px] text-[var(--ink-secondary)]">
              {deletedTrackers.length} deleted tracker{deletedTrackers.length === 1 ? '' : 's'},{' '}
              {deletedItems.length} deleted item{deletedItems.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEmptyTrash()}
              className="h-[28px] px-2.5 rounded-[6px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[11.5px] font-medium text-[var(--sla-breach-fg)]"
            >
              Empty Trash (Older than 30 Days)
            </button>
          </div>

          <div className="flex flex-col gap-1 max-h-[160px] overflow-y-auto">
            {deletedTrackers.map((t) => (
              <div
                key={t.id}
                className="h-[32px] px-2.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between text-[12px]"
              >
                <span className="truncate text-[var(--ink-primary)]">Tracker: {t.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(async () => {
                      await restoreTracker(t.id);
                      await loadTrash();
                    })
                  }
                  className="text-[11.5px] font-medium text-[var(--accent)]"
                >
                  Restore
                </button>
              </div>
            ))}
            {deletedItems.map((item) => (
              <div
                key={item.id}
                className="h-[32px] px-2.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between text-[12px]"
              >
                <span className="truncate text-[var(--ink-primary)]">
                  <span className="font-mono text-[11px] text-[var(--ink-tertiary)] mr-1.5">
                    {item.code}
                  </span>
                  {item.title}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(async () => {
                      await restoreItems([item.id]);
                      await loadTrash();
                    })
                  }
                  className="text-[11.5px] font-medium text-[var(--accent)]"
                >
                  Restore
                </button>
              </div>
            ))}
            {deletedTrackers.length === 0 && deletedItems.length === 0 && (
              <div className="py-3 text-[12px] text-[var(--ink-tertiary)]">Trash is empty.</div>
            )}
          </div>

          {/* Expandable Advanced Storage Info */}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-2">
            <button
              type="button"
              aria-expanded={showDiagnostics}
              onClick={() => void handleToggleDiagnostics()}
              className="flex items-center justify-between text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <span>Advanced Storage Info</span>
              <span className="font-mono text-[11px]">{showDiagnostics ? '−' : '+'}</span>
            </button>
            {showDiagnostics && diagnostics && (
              <div className="p-2.5 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex flex-col gap-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                <div className="truncate" title={diagnostics.db_path}>
                  DB: {diagnostics.db_path}
                </div>
                <div>Schema version: {diagnostics.schema_version}</div>
                <div>
                  DB size: {formatBytes(diagnostics.db_size_bytes)} ({diagnostics.db_size_bytes}{' '}
                  bytes)
                </div>
                <div>Backups stored: {diagnostics.backup_count}</div>
              </div>
            )}
          </div>
        </div>
      )}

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
        </div>
      </div>
    </ModalShell>
  );
}
