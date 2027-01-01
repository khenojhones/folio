import { invoke } from '@tauri-apps/api/core';
import type {
  AppSettings,
  FtsSearchHit,
  Item,
  ItemEvent,
  LockState,
  PatchImportResult,
  StorageClient,
  StorageDiagnostics,
  Subtask,
  Tracker,
  VaultInfo,
  WorkbookSpec,
} from '../core/types';

export function createTauriStorageClient(): StorageClient {
  return {
    getVaultInfo(): Promise<VaultInfo> {
      return invoke<VaultInfo>('get_vault_info');
    },
    openVaultFolder(): Promise<void> {
      return invoke<void>('open_vault_folder');
    },
    changeVaultFolder(newPath: string, mode: 'move' | 'switch'): Promise<VaultInfo> {
      return invoke<VaultInfo>('change_vault_folder', { newPath, mode });
    },
    checkVaultExists(path: string): Promise<boolean> {
      return invoke<boolean>('check_vault_exists', { path });
    },

    getAllSettings(): Promise<Partial<AppSettings>> {
      return invoke<Partial<AppSettings>>('get_all_settings');
    },
    setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
      // Rust command `set_setting` expects `value_json: serde_json::Value` and serializes it internally.
      return invoke<void>('set_setting', { key, valueJson: value });
    },

    listTrackers(includeDeleted: boolean): Promise<Tracker[]> {
      return invoke<Tracker[]>('list_trackers', { includeDeleted });
    },
    upsertTracker(tracker: Tracker): Promise<void> {
      return invoke<void>('upsert_tracker', { tracker });
    },
    softDeleteTracker(id: string, deletedAtMs: number, nowIso: string): Promise<void> {
      return invoke<void>('soft_delete_tracker', { id, deletedAtMs, nowIso });
    },
    restoreTracker(id: string, nowIso: string): Promise<void> {
      return invoke<void>('restore_tracker', { id, nowIso });
    },

    listItems(
      trackerId: string,
      includeArchived: boolean,
      includeDeleted: boolean
    ): Promise<Item[]> {
      return invoke<Item[]>('list_items', { trackerId, includeArchived, includeDeleted });
    },
    listAllActiveItems(): Promise<Item[]> {
      return invoke<Item[]>('list_all_active_items');
    },
    createItem(item: Item, initialEvent: ItemEvent): Promise<Item> {
      return invoke<Item>('create_item', { item, initialEvent });
    },
    updateItem(item: Item, event?: ItemEvent): Promise<void> {
      return invoke<void>('update_item', { item, event: event ?? null });
    },
    bulkUpdateItems(items: Item[], events: ItemEvent[]): Promise<void> {
      return invoke<void>('bulk_update_items', { items, events });
    },
    softDeleteItems(
      ids: string[],
      deletedAtMs: number,
      nowIso: string,
      actorName: string | null
    ): Promise<void> {
      return invoke<void>('soft_delete_items', { ids, deletedAtMs, nowIso, actorName });
    },
    restoreItems(ids: string[], nowIso: string, actorName: string | null): Promise<void> {
      return invoke<void>('restore_items', { ids, nowIso, actorName });
    },

    listSubtasks(itemId: string): Promise<Subtask[]> {
      return invoke<Subtask[]>('list_subtasks', { itemId });
    },
    listSubtasksForTracker(trackerId: string): Promise<Subtask[]> {
      return invoke<Subtask[]>('list_subtasks_for_tracker', { trackerId });
    },
    upsertSubtask(subtask: Subtask): Promise<void> {
      return invoke<void>('upsert_subtask', { subtask });
    },
    softDeleteSubtask(id: string, deletedAtMs: number, nowIso: string): Promise<void> {
      return invoke<void>('soft_delete_subtask', { id, deletedAtMs, nowIso });
    },

    listEvents(itemId: string): Promise<ItemEvent[]> {
      return invoke<ItemEvent[]>('list_events', { itemId });
    },
    listEventsForTracker(trackerId: string): Promise<ItemEvent[]> {
      return invoke<ItemEvent[]>('list_events_for_tracker', { trackerId });
    },
    appendEvent(event: ItemEvent): Promise<void> {
      return invoke<void>('append_event', { event });
    },

    searchFts(query: string, trackerId?: string): Promise<FtsSearchHit[]> {
      return invoke<FtsSearchHit[]>('search_fts', { query, trackerId: trackerId ?? null });
    },
    purgeTrashOlderThan(cutoffEpochMs: number): Promise<number> {
      return invoke<number>('purge_trash_older_than', { cutoffEpochMs });
    },

    exportFolioArchive(destPath: string, passphrase?: string): Promise<void> {
      return invoke<void>('export_folio_archive', { destPath, passphrase: passphrase ?? null });
    },
    importFolioArchive(srcPath: string, passphrase?: string): Promise<void> {
      return invoke<void>('import_folio_archive', { srcPath, passphrase: passphrase ?? null });
    },
    exportPatchFile(destPath: string, sinceEpochMs: number): Promise<void> {
      return invoke<void>('export_patch_file', { destPath, sinceEpochMs });
    },
    importPatchFile(srcPath: string): Promise<PatchImportResult> {
      return invoke<PatchImportResult>('import_patch_file', { srcPath });
    },
    exportTextFile(destPath: string, content: string): Promise<void> {
      return invoke<void>('export_text_file', { destPath, content });
    },
    exportXlsxFile(destPath: string, workbook: WorkbookSpec): Promise<void> {
      return invoke<void>('export_xlsx_file', { destPath, workbook });
    },
    readTextFile(srcPath: string): Promise<string> {
      return invoke<string>('read_text_file', { srcPath });
    },

    setLocalLock(passphrase: string, autoLockMinutes: number): Promise<void> {
      return invoke<void>('set_local_lock', { passphrase, autoLockMinutes });
    },
    verifyLocalLock(passphrase: string): Promise<boolean> {
      return invoke<boolean>('verify_local_lock', { passphrase });
    },
    lockApp(): Promise<void> {
      return invoke<void>('lock_app');
    },
    clearLocalLock(): Promise<void> {
      return invoke<void>('clear_local_lock');
    },
    getLockState(): Promise<LockState> {
      return invoke<LockState>('get_lock_state');
    },

    getStorageDiagnostics(): Promise<StorageDiagnostics> {
      return invoke<StorageDiagnostics>('get_storage_diagnostics');
    },
    setGlobalHotkey(hotkey: string): Promise<void> {
      return invoke<void>('set_global_hotkey', { hotkey });
    },
    notifyItemsChanged(): Promise<void> {
      return invoke<void>('notify_items_changed');
    },
  };
}
