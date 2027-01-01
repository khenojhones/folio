export type InkName = 'prussian' | 'indigo' | 'pine' | 'terracotta' | 'plum';

export type StatusCategory = 'backlog' | 'active' | 'paused' | 'done';

export type PriorityLevel = 'low' | 'normal' | 'high' | 'urgent';

export type TraitKey = 'pipeline' | 'sla' | 'physical' | 'hierarchy' | 'metrics';

export type TraitFlags = Record<TraitKey, boolean>;

export interface TrackerVocabulary {
  statusLabel: string;
  placeholder: string;
  secondaryLabel: string;
  codePrefix: string;
  itemSingular?: string;
  itemPlural?: string;
}

export interface TrackerStatus {
  id: string;
  label: string;
  color: string;
  category: StatusCategory;
}

export type CustomFieldType = 'text' | 'single_select' | 'date' | 'number';

export interface CustomFieldDef {
  id: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  archived?: boolean;
}

export interface SlaTier {
  key: string;
  label: string;
  workDays: number;
}

export interface SlaRules {
  tiers: SlaTier[];
  defaultTier: string;
  warningPct: number;
}

export interface LunchBreak {
  start: string; // HH:mm
  end: string;   // HH:mm
}

export interface HolidayEntry {
  id: string;
  date: string;             // YYYY-MM-DD
  end_date: string | null;  // YYYY-MM-DD inclusive, or null for single day
  start_time: string | null; // HH:mm, or null for full day
  end_time: string | null;   // HH:mm, or null for full day
  label: string;
}

export interface CalendarConfig {
  iana_timezone: string;
  work_days: number[]; // ISO weekdays: 1=Mon .. 7=Sun
  work_start: string;  // HH:mm
  work_end: string;    // HH:mm
  lunch_break: LunchBreak | null;
  holidays: HolidayEntry[];
}

export interface LocalLockConfig {
  enabled: boolean;
  auto_lock_minutes: number;
}

export type ThemeMode = 'light' | 'dark';
export type DensityMode = 'compact' | 'airy';
export type FontSizeMode = 'sm' | 'md' | 'lg' | 'xl';

export interface AppSettings {
  setup_completed: boolean;
  selected_profiles: string[];
  theme: ThemeMode;
  density: DensityMode;
  font_size: FontSizeMode;
  active_operator: string | null;
  operator_list: string[];
  show_operator_switcher: boolean;
  global_hotkey: string;
  last_patch_export_at: string | null;
  calendar_config: CalendarConfig;
  local_lock: LocalLockConfig;
  last_active_tracker_id: string | null;
  excel_export_configs: Record<string, ExcelExportConfig>;
}

export type ExcelColumnKind = 'builtin' | 'custom_field' | 'blank' | 'static';
export type ExcelStatusScope = 'all' | 'open' | 'completed';
export type ExcelDateRangeMode = 'all_time' | 'this_month' | 'last_30d' | 'custom';

export interface ExcelColumnConfig {
  id: string;
  kind: ExcelColumnKind;
  fieldId?: string;
  label: string;
  staticValue?: string;
  enabled: boolean;
}

export interface ExcelExportConfig {
  columns: ExcelColumnConfig[];
  statusScope: ExcelStatusScope;
  includeAudit: boolean;
}

export type ExcelCellTone = 'ok' | 'warn' | 'danger' | 'muted';

export type ExcelCellValue =
  | { kind: 'empty' }
  | {
      kind: 'text';
      value: string;
      quote_prefix?: boolean;
      tone?: ExcelCellTone;
      wrap?: boolean;
    }
  | { kind: 'number'; value: number }
  | { kind: 'date'; year: number; month: number; day: number }
  | {
      kind: 'datetime';
      year: number;
      month: number;
      day: number;
      hour: number;
      minute: number;
      second: number;
    };

export interface ExcelColumnSpec {
  header: string;
  width: number;
}

export interface ExcelSheetSpec {
  name: string;
  columns: ExcelColumnSpec[];
  rows: ExcelCellValue[][];
}

export interface WorkbookSpec {
  sheets: ExcelSheetSpec[];
}

export interface PauseInterval {
  pausedAt: string;         // ISO-8601 with offset
  resumedAt: string | null; // ISO-8601 with offset, or null while paused
}

export interface Tracker {
  id: string;
  name: string;
  ink: InkName;
  icon_key: string;
  traits: TraitFlags;
  vocabulary: TrackerVocabulary;
  statuses: TrackerStatus[];
  custom_fields: CustomFieldDef[];
  sla_rules: SlaRules;
  next_seq: number;
  sort_order: number;
  is_archived: number; // 0 | 1
  deleted_at: number | null; // Unix epoch ms when soft-deleted
  created_at: string;        // ISO-8601 with offset
  updated_at: string;        // ISO-8601 with offset
}

export interface Item {
  id: string;
  tracker_id: string;
  code: string;
  title: string;
  status_id: string;
  priority: PriorityLevel | null;
  last_context_note: string;
  custom_values: Record<string, string | number | null>;
  searchable_values_text: string;
  points: number | null;
  sla_tier: string | null;
  sla_started_at: string | null;
  sla_due_at: string | null;
  sla_paused_at: string | null;
  sla_pause_intervals: PauseInterval[];
  sla_completed_at: string | null;
  is_archived: number; // 0 | 1
  deleted_at: number | null; // Unix epoch ms when soft-deleted
  created_at: string;        // ISO-8601 with offset
  updated_at: string;        // ISO-8601 with offset
}

export interface Subtask {
  id: string;
  item_id: string;
  text: string;
  done: number; // 0 | 1
  sort_order: number;
  deleted_at: number | null;
  updated_at: string;
}

export type ItemEventType =
  | 'created'
  | 'status_changed'
  | 'context_updated'
  | 'sla_paused'
  | 'sla_resumed'
  | 'sla_recalculated'
  | 'field_updated'
  | 'subtask_updated'
  | 'archived'
  | 'restored'
  | 'reverted';

export interface ItemEvent {
  id: string;
  item_id: string;
  tracker_id: string;
  event_type: ItemEventType;
  message: string;
  actor_name: string | null;
  payload_json: string | null;
  created_at: string;
}

export interface PurgedTombstone {
  entity_type: 'tracker' | 'item' | 'subtask';
  entity_id: string;
  deleted_at_ms: number;
}

export interface BlueprintPayload {
  name: string;
  ink: InkName;
  iconKey: string;
  traits: TraitFlags;
  vocabulary: TrackerVocabulary;
  statuses: TrackerStatus[];
  customFields: CustomFieldDef[];
  slaRules: SlaRules;
}

export interface BlueprintFile {
  format: 'folio-blueprint';
  schemaVersion: 1;
  exportedAt: string;
  blueprint: BlueprintPayload;
}

export interface PatchFile {
  format: 'folio-patch';
  schemaVersion: 1;
  exportedAt: string;
  sinceCursor: number;
  trackers: Tracker[];
  items: Item[];
  subtasks: Subtask[];
  itemEvents: ItemEvent[];
}

export type PatchWindow = 'since_last' | '7d' | '30d' | 'all';

export interface PatchImportResult {
  trackersUpserted: number;
  itemsUpserted: number;
  subtasksUpserted: number;
  eventsInserted: number;
  codeCollisions: Array<{
    code: string;
    existingItemId: string;
    incomingItemId: string;
  }>;
}

export interface VaultInfo {
  vault_path: string;
  db_path: string;
  is_portable: boolean;
  exists: boolean;
}

export interface StorageDiagnostics {
  vault_path: string;
  db_path: string;
  schema_version: number;
  db_size_bytes: number;
  backup_count: number;
}

export interface FtsSearchHit {
  item_id: string;
  tracker_id: string;
  code: string;
  title: string;
}

export interface LockState {
  enabled: boolean;
  auto_lock_minutes: number;
}

export interface StorageClient {
  getVaultInfo(): Promise<VaultInfo>;
  openVaultFolder(): Promise<void>;
  changeVaultFolder(newPath: string, mode: 'move' | 'switch'): Promise<VaultInfo>;
  checkVaultExists(path: string): Promise<boolean>;

  getAllSettings(): Promise<Partial<AppSettings>>;
  setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void>;

  listTrackers(includeDeleted: boolean): Promise<Tracker[]>;
  upsertTracker(tracker: Tracker): Promise<void>;
  softDeleteTracker(id: string, deletedAtMs: number, nowIso: string): Promise<void>;
  restoreTracker(id: string, nowIso: string): Promise<void>;

  listItems(trackerId: string, includeArchived: boolean, includeDeleted: boolean): Promise<Item[]>;
  listAllActiveItems(): Promise<Item[]>;
  createItem(item: Item, initialEvent: ItemEvent): Promise<Item>;
  updateItem(item: Item, event?: ItemEvent): Promise<void>;
  bulkUpdateItems(items: Item[], events: ItemEvent[]): Promise<void>;
  softDeleteItems(ids: string[], deletedAtMs: number, nowIso: string, actorName: string | null): Promise<void>;
  restoreItems(ids: string[], nowIso: string, actorName: string | null): Promise<void>;

  listSubtasks(itemId: string): Promise<Subtask[]>;
  listSubtasksForTracker(trackerId: string): Promise<Subtask[]>;
  upsertSubtask(subtask: Subtask): Promise<void>;
  softDeleteSubtask(id: string, deletedAtMs: number, nowIso: string): Promise<void>;

  listEvents(itemId: string): Promise<ItemEvent[]>;
  listEventsForTracker(trackerId: string): Promise<ItemEvent[]>;
  appendEvent(event: ItemEvent): Promise<void>;

  searchFts(query: string, trackerId?: string): Promise<FtsSearchHit[]>;
  purgeTrashOlderThan(cutoffEpochMs: number): Promise<number>;

  exportFolioArchive(destPath: string, passphrase?: string): Promise<void>;
  importFolioArchive(srcPath: string, passphrase?: string): Promise<void>;
  exportPatchFile(destPath: string, sinceEpochMs: number): Promise<void>;
  importPatchFile(srcPath: string): Promise<PatchImportResult>;
  exportTextFile(destPath: string, content: string): Promise<void>;
  exportXlsxFile(destPath: string, workbook: WorkbookSpec): Promise<void>;
  readTextFile(srcPath: string): Promise<string>;

  setLocalLock(passphrase: string, autoLockMinutes: number): Promise<void>;
  verifyLocalLock(passphrase: string): Promise<boolean>;
  lockApp?(): Promise<void>;
  clearLocalLock(): Promise<void>;
  getLockState(): Promise<LockState>;

  getStorageDiagnostics(): Promise<StorageDiagnostics>;
  setGlobalHotkey(hotkey: string): Promise<void>;
  notifyItemsChanged(): Promise<void>;
}
