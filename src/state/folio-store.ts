import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  computeSearchableValuesText,
  nowIsoInTz,
} from '../core/datetime';
import {
  BLUEPRINT_PRESETS,
  DEFAULT_CALENDAR_CONFIG,
  createCustomTracker,
  createTrackerFromPreset,
  type PresetKey,
} from '../core/presets';
import { parseQuickInput } from '../core/quick-capture-parser';
import {
  computeDueAt,
  normalizeStartToWorkingMinute,
  recalculateActiveItems,
} from '../core/sla-engine';
import type {
  AppSettings,
  CalendarConfig,
  InkName,
  Item,
  ItemEvent,
  PauseInterval,
  PriorityLevel,
  SlaRules,
  StorageClient,
  Subtask,
  ThemeMode,
  Tracker,
  TraitFlags,
  VaultInfo,
} from '../core/types';
import { createTauriStorageClient } from '../services/tauri-storage';

export type SettingsTab =
  | 'general'
  | 'vault'
  | 'shared_desk'
  | 'calendar'
  | 'privacy'
  | 'trash';

export type WorkspacePage =
  | 'briefing'
  | 'all'
  | 'board'
  | 'deadlines'
  | 'print_queue'
  | 'completed';

export type ActiveModal =
  | null
  | { type: 'new_item'; defaultTrackerId?: string }
  | { type: 'new_tracker' }
  | { type: 'tracker_settings'; trackerId: string }
  | { type: 'app_settings'; tab?: SettingsTab }
  | { type: 'working_calendar' }
  | { type: 'command_palette' }
  | { type: 'html_report'; trackerId?: string }
  | { type: 'claim_stub_print'; itemId: string }
  | { type: 'batch_labels_print'; itemIds: string[] };

export interface StampHudState {
  itemId: string;
  code: string;
  title: string;
  trackerName: string;
  ink: InkName;
  dueAtIso: string | null;
  shownAtMs: number;
}

export type UndoEntry =
  | {
      id: string;
      label: string;
      kind: 'create_item';
      itemId: string;
      trackerId: string;
    }
  | {
      id: string;
      label: string;
      kind: 'update_items';
      snapshots: Item[];
    }
  | {
      id: string;
      label: string;
      kind: 'soft_delete_items';
      itemIds: string[];
    };

export interface CreateCaptureOptions {
  overrideSlaTier?: string | null;
  overridePoints?: number | null;
  overrideStatusId?: string;
  overridePriority?: PriorityLevel | null;
  contextNote?: string;
}

export interface FirstRunSetupPayload {
  profiles?: PresetKey[];
  preset?: PresetKey | 'custom';
  workspaceName?: string;
  traits?: TraitFlags;
  calendarConfig?: CalendarConfig;
  operatorName: string;
  theme: ThemeMode;
  includeSamples: boolean;
}

export interface FolioContextValue {
  client: StorageClient;
  ready: boolean;
  setupCompleted: boolean;
  locked: boolean;
  vaultInfo: VaultInfo | null;
  settings: AppSettings;
  trackers: Tracker[];
  items: Item[];
  subtasksByItemId: Record<string, Subtask[]>;
  eventsByItemId: Record<string, ItemEvent[]>;
  activeRoute: 'briefing' | string;
  activeTrackerId: string | null;
  activePage: WorkspacePage;
  viewMode: 'table' | 'kanban';
  selectedItemId: string | null;
  checkedIds: Set<string>;
  focusedIndex: number;
  undoStack: UndoEntry[];
  stampHud: StampHudState | null;
  activeModal: ActiveModal;
  searchQuery: string;
  statusFilter: string | null;
  slaFilter: string | null;
  activeTracker: Tracker | null;
  isSidebarOpen: boolean;
  printBatchItemIds: string[];

  createItemFromCapture: (
    trackerId: string,
    rawInput: string,
    customValues?: Record<string, string | number | null>,
    options?: CreateCaptureOptions
  ) => Promise<Item | null>;
  updateItem: (
    item: Item,
    event?: Partial<ItemEvent> & { event_type: ItemEvent['event_type']; message: string }
  ) => Promise<void>;
  setItemStatus: (itemId: string, newStatusId: string) => Promise<void>;
  bulkSetStatus: (ids: string[], newStatusId: string) => Promise<void>;
  remapAndDeleteStatus: (
    trackerId: string,
    statusToDeleteId: string,
    targetStatusId: string
  ) => Promise<void>;
  updateContextNote: (itemId: string, note: string) => Promise<void>;
  toggleSlaPause: (itemId: string) => Promise<void>;
  softDeleteItems: (ids: string[]) => Promise<void>;
  restoreItems: (ids: string[]) => Promise<void>;
  undoLastAction: () => Promise<void>;
  recalculateCalendarSla: (nextCalendar: CalendarConfig) => Promise<number>;

  switchRoute: (route: 'briefing' | string) => void;
  setActivePage: (page: WorkspacePage) => void;
  switchWorkspace: (trackerId: string) => void;
  setViewMode: (mode: 'table' | 'kanban') => void;
  setSelectedItemId: (id: string | null) => void;
  toggleCheckedId: (id: string) => void;
  setCheckedIds: (ids: string[] | Set<string>) => void;
  clearSelection: () => void;
  setFocusedIndex: (idx: number) => void;
  setSearchQuery: (q: string) => void;
  setStatusFilter: (statusId: string | null) => void;
  setSlaFilter: (state: string | null) => void;
  setActiveModal: (modal: ActiveModal) => void;
  setActiveOperator: (name: string | null) => Promise<void>;
  updateSettings: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  completeFirstRunSetup: (payload: FirstRunSetupPayload) => Promise<void>;

  createTracker: (tracker: Tracker) => Promise<void>;
  upsertTracker: (tracker: Tracker) => Promise<void>;
  softDeleteTracker: (id: string) => Promise<void>;
  restoreTracker: (id: string) => Promise<void>;

  loadSubtasks: (itemId: string) => Promise<Subtask[]>;
  upsertSubtask: (subtask: Subtask) => Promise<void>;
  softDeleteSubtask: (id: string, itemId: string) => Promise<void>;
  loadEvents: (itemId: string) => Promise<ItemEvent[]>;

  unlockApp: (passphrase: string) => Promise<boolean>;
  lockApp: () => void;
  refreshFromDisk: (options?: { syncLock?: boolean }) => Promise<void>;
  dismissStampHud: () => void;
  dismissUndoToast: () => void;
  setSidebarOpen: (open: boolean) => void;
  setPrintBatchItemIds: (ids: string[]) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  setup_completed: false,
  selected_profiles: [],
  theme: 'light',
  density: 'compact',
  font_size: 'md',
  active_operator: null,
  operator_list: [],
  show_operator_switcher: false,
  global_hotkey: 'Alt+Shift+Space',
  last_patch_export_at: null,
  calendar_config: DEFAULT_CALENDAR_CONFIG,
  local_lock: {
    enabled: false,
    auto_lock_minutes: 15,
  },
  last_active_tracker_id: null,
};

function generateUuid(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mergeSettings(raw: Partial<AppSettings>): AppSettings {
  const rawCalendar = raw.calendar_config;
  const rawLock = raw.local_lock;
  const validFontSizes = new Set<AppSettings['font_size']>(['sm', 'md', 'lg', 'xl']);
  const fontSize: AppSettings['font_size'] =
    raw.font_size && validFontSizes.has(raw.font_size) ? raw.font_size : 'md';
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    font_size: fontSize,
    selected_profiles: Array.isArray(raw.selected_profiles)
      ? raw.selected_profiles
      : DEFAULT_SETTINGS.selected_profiles,
    operator_list: Array.isArray(raw.operator_list)
      ? raw.operator_list
      : DEFAULT_SETTINGS.operator_list,
    calendar_config: rawCalendar
      ? {
          ...DEFAULT_CALENDAR_CONFIG,
          ...rawCalendar,
          work_days: Array.isArray(rawCalendar.work_days)
            ? rawCalendar.work_days
            : DEFAULT_CALENDAR_CONFIG.work_days,
          holidays: Array.isArray(rawCalendar.holidays) ? rawCalendar.holidays : [],
          lunch_break:
            rawCalendar.lunch_break === undefined
              ? DEFAULT_CALENDAR_CONFIG.lunch_break
              : rawCalendar.lunch_break,
        }
      : DEFAULT_CALENDAR_CONFIG,
    local_lock: rawLock
      ? {
          enabled: Boolean(rawLock.enabled),
          auto_lock_minutes:
            typeof rawLock.auto_lock_minutes === 'number' && rawLock.auto_lock_minutes > 0
              ? rawLock.auto_lock_minutes
              : 15,
        }
      : DEFAULT_SETTINGS.local_lock,
  };
}

function sortTrackers(list: Tracker[]): Tracker[] {
  return [...list].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.created_at.localeCompare(b.created_at);
  });
}

function closeOpenPauses(intervals: PauseInterval[], resumedAt: string): PauseInterval[] {
  return intervals.map((iv) => (iv.resumedAt === null ? { ...iv, resumedAt } : iv));
}

function applyStatusTransition(
  item: Item,
  tracker: Tracker,
  newStatusId: string,
  calendar: CalendarConfig,
  nowIso: string
): { nextItem: Item; fromLabel: string; toLabel: string } {
  const prevStatus = tracker.statuses.find((s) => s.id === item.status_id);
  const nextStatus = tracker.statuses.find((s) => s.id === newStatusId);
  const prevCat = prevStatus?.category;
  const nextCat = nextStatus?.category;

  let slaPausedAt = item.sla_paused_at;
  let slaPauseIntervals = [...item.sla_pause_intervals];
  let slaCompletedAt = item.sla_completed_at;
  let slaDueAt = item.sla_due_at;

  const hasSla = tracker.traits.sla && Boolean(item.sla_tier) && Boolean(item.sla_started_at);
  const tier = hasSla ? tracker.sla_rules.tiers.find((t) => t.key === item.sla_tier) : undefined;

  if (nextCat === 'done') {
    if (slaPausedAt !== null) {
      slaPauseIntervals = closeOpenPauses(slaPauseIntervals, nowIso);
      slaPausedAt = null;
    }
    if (tracker.traits.sla && slaCompletedAt === null) {
      slaCompletedAt = nowIso;
    }
  } else {
    if (prevCat === 'done') {
      slaCompletedAt = null;
    }
    if (nextCat === 'paused') {
      if (hasSla && slaPausedAt === null) {
        slaPausedAt = nowIso;
        slaPauseIntervals = [...slaPauseIntervals, { pausedAt: nowIso, resumedAt: null }];
      }
    } else if (slaPausedAt !== null) {
      slaPauseIntervals = closeOpenPauses(slaPauseIntervals, nowIso);
      slaPausedAt = null;
      if (hasSla && tier && item.sla_started_at) {
        slaDueAt = computeDueAt(item.sla_started_at, tier.workDays, calendar, slaPauseIntervals);
      }
    } else if (prevCat === 'done' && hasSla && tier && item.sla_started_at) {
      slaDueAt = computeDueAt(item.sla_started_at, tier.workDays, calendar, slaPauseIntervals);
    }
  }

  return {
    nextItem: {
      ...item,
      status_id: newStatusId,
      sla_paused_at: slaPausedAt,
      sla_pause_intervals: slaPauseIntervals,
      sla_completed_at: slaCompletedAt,
      sla_due_at: slaDueAt,
      updated_at: nowIso,
    },
    fromLabel: prevStatus?.label ?? item.status_id,
    toLabel: nextStatus?.label ?? newStatusId,
  };
}

const FolioContext = createContext<FolioContextValue | null>(null);

export interface FolioProviderProps {
  client?: StorageClient;
  children: ReactNode;
}

export function FolioProvider({ client: injectedClient, children }: FolioProviderProps) {
  const clientRef = useRef<StorageClient>(injectedClient ?? createTauriStorageClient());
  const client = clientRef.current;

  const [ready, setReady] = useState(false);
  const [setupCompleted, setSetupCompleted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [vaultInfo, setVaultInfo] = useState<VaultInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [subtasksByItemId, setSubtasksByItemId] = useState<Record<string, Subtask[]>>({});
  const [eventsByItemId, setEventsByItemId] = useState<Record<string, ItemEvent[]>>({});
  const [activeTrackerId, setActiveTrackerId] = useState<string | null>(null);
  const [activePage, setActivePageState] = useState<WorkspacePage>('briefing');
  const [viewMode, setViewModeState] = useState<'table' | 'kanban'>('table');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [checkedIds, setCheckedIdsState] = useState<Set<string>>(() => new Set());
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [stampHud, setStampHud] = useState<StampHudState | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [slaFilter, setSlaFilter] = useState<string | null>(null);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [printBatchItemIds, setPrintBatchItemIds] = useState<string[]>([]);

  const trackersRef = useRef(trackers);
  const itemsRef = useRef(items);
  const settingsRef = useRef(settings);
  const undoStackRef = useRef(undoStack);
  const vaultPathRef = useRef<string | null>(null);

  useEffect(() => {
    trackersRef.current = trackers;
  }, [trackers]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    undoStackRef.current = undoStack;
  }, [undoStack]);

  const refreshFromDisk = useCallback(async (options?: { syncLock?: boolean }) => {
    const [nextVault, rawSettings, nextTrackers, nextItems, lockState] = await Promise.all([
      client.getVaultInfo(),
      client.getAllSettings(),
      client.listTrackers(false),
      client.listAllActiveItems(),
      client.getLockState(),
    ]);

    const merged = mergeSettings(rawSettings);
    merged.local_lock = {
      enabled: lockState.enabled,
      auto_lock_minutes: lockState.auto_lock_minutes,
    };

    const sorted = sortTrackers(nextTrackers);
    const hasExistingTrackers = sorted.length > 0;
    const isSetupDone = Boolean(merged.setup_completed) || hasExistingTrackers;
    const vaultChanged =
      vaultPathRef.current !== null && vaultPathRef.current !== nextVault.vault_path;
    vaultPathRef.current = nextVault.vault_path;

    setVaultInfo(nextVault);
    setSettings(merged);
    setTrackers(sorted);
    setItems(nextItems);
    setSetupCompleted(isSetupDone);
    if (!ready || options?.syncLock || vaultChanged) {
      setLocked(lockState.enabled);
    }
    setActiveTrackerId((prev) => {
      if (prev && sorted.some((t) => t.id === prev)) return prev;
      if (merged.last_active_tracker_id && sorted.some((t) => t.id === merged.last_active_tracker_id)) {
        return merged.last_active_tracker_id;
      }
      return sorted[0]?.id ?? null;
    });
  }, [client, ready]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [nextVault, rawSettings, nextTrackers, nextItems, lockState] = await Promise.all([
          client.getVaultInfo(),
          client.getAllSettings(),
          client.listTrackers(false),
          client.listAllActiveItems(),
          client.getLockState(),
        ]);
        if (cancelled) return;

        const merged = mergeSettings(rawSettings);
        merged.local_lock = {
          enabled: lockState.enabled,
          auto_lock_minutes: lockState.auto_lock_minutes,
        };
        const sorted = sortTrackers(nextTrackers);
        const isSetupDone = Boolean(merged.setup_completed) || sorted.length > 0;

        vaultPathRef.current = nextVault.vault_path;
        setVaultInfo(nextVault);
        setSettings(merged);
        setTrackers(sorted);
        setItems(nextItems);
        setSetupCompleted(isSetupDone);
        setLocked(lockState.enabled);
        const preferredId =
          merged.last_active_tracker_id && sorted.some((t) => t.id === merged.last_active_tracker_id)
            ? merged.last_active_tracker_id
            : sorted[0]?.id ?? null;
        setActiveTrackerId(preferredId);
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Inactivity auto-lock timer when Local Lock is enabled.
  useEffect(() => {
    if (!ready || locked || !settings.local_lock.enabled) return;
    const minutes = settings.local_lock.auto_lock_minutes;
    if (!minutes || minutes <= 0) return;

    const timeoutMs = minutes * 60_000;
    const triggerLock = () => {
      setLocked(true);
      void client.lockApp?.().catch(() => {});
    };
    let timerId = window.setTimeout(triggerLock, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(triggerLock, timeoutMs);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'] as const;
    for (const evt of events) {
      window.addEventListener(evt, resetTimer, { passive: true });
    }
    return () => {
      window.clearTimeout(timerId);
      for (const evt of events) {
        window.removeEventListener(evt, resetTimer);
      }
    };
  }, [client, ready, locked, settings.local_lock.enabled, settings.local_lock.auto_lock_minutes]);

  const activeTracker = useMemo(() => {
    if (trackers.length === 0) return null;
    if (activeTrackerId) {
      const found = trackers.find((t) => t.id === activeTrackerId);
      if (found) return found;
    }
    return trackers[0] ?? null;
  }, [activeTrackerId, trackers]);

  const activeRoute = useMemo<'briefing' | string>(
    () => (activePage === 'briefing' ? 'briefing' : activeTracker?.id ?? 'briefing'),
    [activePage, activeTracker]
  );

  // Auto-fallback away from trait-specific pages when the active tracker disables that trait.
  useEffect(() => {
    if (!activeTracker) return;
    if (activePage === 'board' && !activeTracker.traits.pipeline) {
      setActivePageState('all');
      setViewModeState('table');
    } else if (activePage === 'deadlines' && !activeTracker.traits.sla) {
      setActivePageState('all');
    } else if (activePage === 'print_queue' && !activeTracker.traits.physical) {
      setActivePageState('all');
    }
  }, [activeTracker, activePage]);

  const pushUndo = useCallback((entry: UndoEntry) => {
    setUndoStack((prev) => [...prev.slice(-24), entry]);
  }, []);

  const appendEventToCache = useCallback((event: ItemEvent) => {
    setEventsByItemId((prev) => {
      const existing = prev[event.item_id];
      if (!existing) return prev;
      return {
        ...prev,
        [event.item_id]: [event, ...existing],
      };
    });
  }, []);

  const createItemFromCapture = useCallback(
    async (
      trackerId: string,
      rawInput: string,
      customValues: Record<string, string | number | null> = {},
      options?: CreateCaptureOptions
    ): Promise<Item | null> => {
      const tracker = trackersRef.current.find((t) => t.id === trackerId);
      if (!tracker) return null;

      const parsed = parseQuickInput(rawInput, tracker.traits, tracker.sla_rules);
      const title = parsed.cleanTitle.trim();
      if (!title) return null;

      const currentSettings = settingsRef.current;
      const calendar = currentSettings.calendar_config;
      const tz = calendar.iana_timezone;
      const nowDate = new Date();
      const nowIso = nowIsoInTz(tz, nowDate);

      let slaTier: string | null = null;
      let slaStartedAt: string | null = null;
      let slaDueAt: string | null = null;
      let slaPausedAt: string | null = null;
      let slaPauseIntervals: PauseInterval[] = [];

      const requestedStatus = options?.overrideStatusId
        ? tracker.statuses.find((s) => s.id === options.overrideStatusId)
        : undefined;
      const initialStatus =
        requestedStatus ??
        tracker.statuses.find((s) => s.category === 'backlog') ??
        tracker.statuses.find((s) => s.category === 'active') ??
        tracker.statuses[0];
      const statusId = initialStatus?.id ?? 'active';

      if (tracker.traits.sla) {
        const chosenTierKey =
          options?.overrideSlaTier === undefined ? parsed.slaTier : options.overrideSlaTier;
        if (chosenTierKey) {
          const tier = tracker.sla_rules.tiers.find((t) => t.key === chosenTierKey);
          if (tier) {
            slaTier = tier.key;
            const rawStartIso = parsed.backdated
              ? nowIsoInTz(tz, new Date(nowDate.getTime() - 86_400_000))
              : nowIso;
            slaStartedAt = normalizeStartToWorkingMinute(rawStartIso, calendar);
            slaDueAt = computeDueAt(slaStartedAt, tier.workDays, calendar, []);
            if (initialStatus?.category === 'paused') {
              slaPausedAt = nowIso;
              slaPauseIntervals = [{ pausedAt: nowIso, resumedAt: null }];
            }
          }
        }
      }

      const points = tracker.traits.metrics
        ? options?.overridePoints === undefined
          ? parsed.points
          : options.overridePoints
        : null;

      const priority: PriorityLevel | null =
        options?.overridePriority === undefined ? parsed.priority : options.overridePriority;
      const contextNote = options?.contextNote?.trim() ?? '';

      const searchableValuesText = computeSearchableValuesText(customValues, tracker.custom_fields);
      const itemId = generateUuid();

      const draftItem: Item = {
        id: itemId,
        tracker_id: tracker.id,
        code: '', // Backend atomically assigns sequential code & increments next_seq
        title,
        status_id: statusId,
        priority,
        last_context_note: contextNote,
        custom_values: { ...customValues },
        searchable_values_text: searchableValuesText,
        points,
        sla_tier: slaTier,
        sla_started_at: slaStartedAt,
        sla_due_at: slaDueAt,
        sla_paused_at: slaPausedAt,
        sla_pause_intervals: slaPauseIntervals,
        sla_completed_at: null,
        is_archived: 0,
        deleted_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const initialEvent: ItemEvent = {
        id: generateUuid(),
        item_id: itemId,
        tracker_id: tracker.id,
        event_type: 'created',
        message: `Created "${title}"`,
        actor_name: currentSettings.active_operator,
        payload_json: null,
        created_at: nowIso,
      };

      const persisted = await client.createItem(draftItem, initialEvent);

      setItems((prev) => [persisted, ...prev]);
      if (persisted.code) {
        setTrackers((prev) =>
          prev.map((t) => (t.id === tracker.id ? { ...t, next_seq: t.next_seq + 1 } : t))
        );
      }
      appendEventToCache(initialEvent);

      pushUndo({
        id: generateUuid(),
        label: `Created ${persisted.code || persisted.title}`,
        kind: 'create_item',
        itemId: persisted.id,
        trackerId: tracker.id,
      });

      if (tracker.traits.physical) {
        setStampHud({
          itemId: persisted.id,
          code: persisted.code,
          title: persisted.title,
          trackerName: tracker.name,
          ink: tracker.ink,
          dueAtIso: persisted.sla_due_at,
          shownAtMs: Date.now(),
        });
      }

      return persisted;
    },
    [appendEventToCache, client, pushUndo]
  );

  const updateItem = useCallback(
    async (
      updatedItem: Item,
      event?: Partial<ItemEvent> & { event_type: ItemEvent['event_type']; message: string }
    ) => {
      const previous = itemsRef.current.find((i) => i.id === updatedItem.id);
      const tracker = trackersRef.current.find((t) => t.id === updatedItem.tracker_id);
      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);

      const searchableValuesText = tracker
        ? computeSearchableValuesText(updatedItem.custom_values, tracker.custom_fields)
        : updatedItem.searchable_values_text;

      const finalItem: Item = {
        ...updatedItem,
        searchable_values_text: searchableValuesText,
        updated_at: nowIso,
      };

      const fullEvent: ItemEvent | undefined = event
        ? {
            id: event.id ?? generateUuid(),
            item_id: finalItem.id,
            tracker_id: finalItem.tracker_id,
            event_type: event.event_type,
            message: event.message,
            actor_name: event.actor_name ?? currentSettings.active_operator,
            payload_json: event.payload_json ?? null,
            created_at: event.created_at ?? nowIso,
          }
        : undefined;

      await client.updateItem(finalItem, fullEvent);
      setItems((prev) => prev.map((i) => (i.id === finalItem.id ? finalItem : i)));
      if (fullEvent) {
        appendEventToCache(fullEvent);
      }
      if (previous) {
        pushUndo({
          id: generateUuid(),
          label: fullEvent?.message ?? `Updated ${finalItem.code || finalItem.title}`,
          kind: 'update_items',
          snapshots: [structuredClone(previous)],
        });
      }
    },
    [appendEventToCache, client, pushUndo]
  );

  const setItemStatus = useCallback(
    async (itemId: string, newStatusId: string) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      if (!item || item.status_id === newStatusId) return;
      const tracker = trackersRef.current.find((t) => t.id === item.tracker_id);
      if (!tracker) return;

      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);
      const { nextItem, fromLabel, toLabel } = applyStatusTransition(
        item,
        tracker,
        newStatusId,
        currentSettings.calendar_config,
        nowIso
      );

      const event: ItemEvent = {
        id: generateUuid(),
        item_id: item.id,
        tracker_id: item.tracker_id,
        event_type: 'status_changed',
        message: `Status changed from ${fromLabel} to ${toLabel}`,
        actor_name: currentSettings.active_operator,
        payload_json: JSON.stringify({ from: item.status_id, to: newStatusId }),
        created_at: nowIso,
      };

      await client.updateItem(nextItem, event);
      setItems((prev) => prev.map((i) => (i.id === nextItem.id ? nextItem : i)));
      appendEventToCache(event);
      pushUndo({
        id: generateUuid(),
        label: `Moved ${item.code || item.title} to ${toLabel}`,
        kind: 'update_items',
        snapshots: [structuredClone(item)],
      });
    },
    [appendEventToCache, client, pushUndo]
  );

  const bulkSetStatus = useCallback(
    async (ids: string[], newStatusId: string) => {
      const idSet = new Set(ids);
      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);

      const snapshots: Item[] = [];
      const updatedItems: Item[] = [];
      const events: ItemEvent[] = [];

      for (const item of itemsRef.current) {
        if (!idSet.has(item.id) || item.status_id === newStatusId) continue;
        const tracker = trackersRef.current.find((t) => t.id === item.tracker_id);
        if (!tracker || !tracker.statuses.some((s) => s.id === newStatusId)) continue;

        const { nextItem, fromLabel, toLabel } = applyStatusTransition(
          item,
          tracker,
          newStatusId,
          currentSettings.calendar_config,
          nowIso
        );
        snapshots.push(structuredClone(item));
        updatedItems.push(nextItem);
        events.push({
          id: generateUuid(),
          item_id: item.id,
          tracker_id: item.tracker_id,
          event_type: 'status_changed',
          message: `Status changed from ${fromLabel} to ${toLabel}`,
          actor_name: currentSettings.active_operator,
          payload_json: JSON.stringify({ from: item.status_id, to: newStatusId }),
          created_at: nowIso,
        });
      }

      if (updatedItems.length === 0) return;

      await client.bulkUpdateItems(updatedItems, events);
      const updatedById = new Map(updatedItems.map((i) => [i.id, i]));
      setItems((prev) => prev.map((i) => updatedById.get(i.id) ?? i));
      for (const evt of events) {
        appendEventToCache(evt);
      }
      pushUndo({
        id: generateUuid(),
        label: `Updated ${updatedItems.length} item${updatedItems.length === 1 ? '' : 's'}`,
        kind: 'update_items',
        snapshots,
      });
    },
    [appendEventToCache, client, pushUndo]
  );

  const remapAndDeleteStatus = useCallback(
    async (trackerId: string, statusToDeleteId: string, targetStatusId: string) => {
      if (statusToDeleteId === targetStatusId) {
        throw new Error('Replacement status must be different from the deleted status');
      }
      const tracker = trackersRef.current.find((t) => t.id === trackerId);
      if (!tracker) return;

      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);
      const affected = itemsRef.current.filter(
        (i) => i.tracker_id === trackerId && i.status_id === statusToDeleteId
      );

      const updatedItems: Item[] = [];
      const events: ItemEvent[] = [];

      for (const item of affected) {
        const { nextItem, fromLabel, toLabel } = applyStatusTransition(
          item,
          tracker,
          targetStatusId,
          currentSettings.calendar_config,
          nowIso
        );
        updatedItems.push(nextItem);
        events.push({
          id: generateUuid(),
          item_id: item.id,
          tracker_id: trackerId,
          event_type: 'status_changed',
          message: `Remapped from removed status ${fromLabel} to ${toLabel}`,
          actor_name: currentSettings.active_operator,
          payload_json: JSON.stringify({ from: statusToDeleteId, to: targetStatusId }),
          created_at: nowIso,
        });
      }

      if (updatedItems.length > 0) {
        await client.bulkUpdateItems(updatedItems, events);
      }

      const nextTracker: Tracker = {
        ...tracker,
        statuses: tracker.statuses.filter((s) => s.id !== statusToDeleteId),
        updated_at: nowIso,
      };
      await client.upsertTracker(nextTracker);

      if (updatedItems.length > 0) {
        const updatedById = new Map(updatedItems.map((i) => [i.id, i]));
        setItems((prev) => prev.map((i) => updatedById.get(i.id) ?? i));
        for (const evt of events) {
          appendEventToCache(evt);
        }
      }
      setTrackers((prev) => prev.map((t) => (t.id === trackerId ? nextTracker : t)));
    },
    [appendEventToCache, client]
  );

  const updateContextNote = useCallback(
    async (itemId: string, note: string) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      if (!item || item.last_context_note === note) return;

      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);
      const nextItem: Item = {
        ...item,
        last_context_note: note,
        updated_at: nowIso,
      };
      const event: ItemEvent = {
        id: generateUuid(),
        item_id: item.id,
        tracker_id: item.tracker_id,
        event_type: 'context_updated',
        message: note.trim()
          ? `Updated note: "${note.trim()}"`
          : 'Cleared "Where I Left Off" note',
        actor_name: currentSettings.active_operator,
        payload_json: null,
        created_at: nowIso,
      };

      await client.updateItem(nextItem, event);
      setItems((prev) => prev.map((i) => (i.id === nextItem.id ? nextItem : i)));
      appendEventToCache(event);
      pushUndo({
        id: generateUuid(),
        label: `Updated note on ${item.code || item.title}`,
        kind: 'update_items',
        snapshots: [structuredClone(item)],
      });
    },
    [appendEventToCache, client, pushUndo]
  );

  const toggleSlaPause = useCallback(
    async (itemId: string) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      if (!item) return;
      const tracker = trackersRef.current.find((t) => t.id === item.tracker_id);
      if (!tracker || !tracker.traits.sla) return;

      const currentSettings = settingsRef.current;
      const calendar = currentSettings.calendar_config;
      const nowIso = nowIsoInTz(calendar.iana_timezone);

      let nextItem: Item;
      let event: ItemEvent;

      if (item.sla_paused_at !== null) {
        const nextIntervals = closeOpenPauses(item.sla_pause_intervals, nowIso);
        const tier = tracker.sla_rules.tiers.find((t) => t.key === item.sla_tier);
        const nextDue =
          tier && item.sla_started_at
            ? computeDueAt(item.sla_started_at, tier.workDays, calendar, nextIntervals)
            : item.sla_due_at;
        nextItem = {
          ...item,
          sla_paused_at: null,
          sla_pause_intervals: nextIntervals,
          sla_due_at: nextDue,
          updated_at: nowIso,
        };
        event = {
          id: generateUuid(),
          item_id: item.id,
          tracker_id: item.tracker_id,
          event_type: 'sla_resumed',
          message: 'Resumed SLA clock',
          actor_name: currentSettings.active_operator,
          payload_json: null,
          created_at: nowIso,
        };
      } else {
        const nextIntervals: PauseInterval[] = [
          ...item.sla_pause_intervals,
          { pausedAt: nowIso, resumedAt: null },
        ];
        nextItem = {
          ...item,
          sla_paused_at: nowIso,
          sla_pause_intervals: nextIntervals,
          updated_at: nowIso,
        };
        event = {
          id: generateUuid(),
          item_id: item.id,
          tracker_id: item.tracker_id,
          event_type: 'sla_paused',
          message: 'Paused SLA clock',
          actor_name: currentSettings.active_operator,
          payload_json: null,
          created_at: nowIso,
        };
      }

      await client.updateItem(nextItem, event);
      setItems((prev) => prev.map((i) => (i.id === nextItem.id ? nextItem : i)));
      appendEventToCache(event);
      pushUndo({
        id: generateUuid(),
        label: item.sla_paused_at !== null ? 'Resumed SLA clock' : 'Paused SLA clock',
        kind: 'update_items',
        snapshots: [structuredClone(item)],
      });
    },
    [appendEventToCache, client, pushUndo]
  );

  const softDeleteItems = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);
      const deletedAtMs = Date.now();

      await client.softDeleteItems(ids, deletedAtMs, nowIso, currentSettings.active_operator);
      const idSet = new Set(ids);
      setItems((prev) => prev.filter((i) => !idSet.has(i.id)));
      setCheckedIdsState((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      setSelectedItemId((prev) => (prev && idSet.has(prev) ? null : prev));

      pushUndo({
        id: generateUuid(),
        label: `Moved ${ids.length} item${ids.length === 1 ? '' : 's'} to Trash`,
        kind: 'soft_delete_items',
        itemIds: [...ids],
      });
    },
    [client, pushUndo]
  );

  const restoreItems = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const currentSettings = settingsRef.current;
      const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);
      await client.restoreItems(ids, nowIso, currentSettings.active_operator);
      const nextItems = await client.listAllActiveItems();
      setItems(nextItems);
    },
    [client]
  );

  const undoLastAction = useCallback(async () => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;

    const entry = stack[stack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));

    const currentSettings = settingsRef.current;
    const nowIso = nowIsoInTz(currentSettings.calendar_config.iana_timezone);
    const actor = currentSettings.active_operator;

    if (entry.kind === 'create_item') {
      await client.softDeleteItems([entry.itemId], Date.now(), nowIso, actor);
      const revertEvent: ItemEvent = {
        id: generateUuid(),
        item_id: entry.itemId,
        tracker_id: entry.trackerId,
        event_type: 'reverted',
        message: `Reverted: ${entry.label}`,
        actor_name: actor,
        payload_json: null,
        created_at: nowIso,
      };
      await client.appendEvent(revertEvent);
      setItems((prev) => prev.filter((i) => i.id !== entry.itemId));
      setSelectedItemId((prev) => (prev === entry.itemId ? null : prev));
      appendEventToCache(revertEvent);
      return;
    }

    if (entry.kind === 'update_items') {
      const restoredItems: Item[] = entry.snapshots.map((snap) => ({
        ...structuredClone(snap),
        updated_at: nowIso,
      }));
      const events: ItemEvent[] = restoredItems.map((item) => ({
        id: generateUuid(),
        item_id: item.id,
        tracker_id: item.tracker_id,
        event_type: 'reverted',
        message: `Reverted: ${entry.label}`,
        actor_name: actor,
        payload_json: null,
        created_at: nowIso,
      }));

      await client.bulkUpdateItems(restoredItems, events);
      const restoredById = new Map(restoredItems.map((i) => [i.id, i]));
      setItems((prev) => prev.map((i) => restoredById.get(i.id) ?? i));
      for (const evt of events) {
        appendEventToCache(evt);
      }
      return;
    }

    if (entry.kind === 'soft_delete_items') {
      await client.restoreItems(entry.itemIds, nowIso, actor);
      const nextItems = await client.listAllActiveItems();
      setItems(nextItems);
      for (const id of entry.itemIds) {
        const item = nextItems.find((i) => i.id === id);
        if (!item) continue;
        const revertEvent: ItemEvent = {
          id: generateUuid(),
          item_id: item.id,
          tracker_id: item.tracker_id,
          event_type: 'reverted',
          message: `Reverted: ${entry.label}`,
          actor_name: actor,
          payload_json: null,
          created_at: nowIso,
        };
        await client.appendEvent(revertEvent);
        appendEventToCache(revertEvent);
      }
    }
  }, [appendEventToCache, client]);

  const recalculateCalendarSla = useCallback(
    async (nextCalendar: CalendarConfig): Promise<number> => {
      await client.setSetting('calendar_config', nextCalendar);
      setSettings((prev) => ({ ...prev, calendar_config: nextCalendar }));

      const rulesByTracker: Record<string, SlaRules> = {};
      for (const t of trackersRef.current) {
        if (t.traits.sla) {
          rulesByTracker[t.id] = t.sla_rules;
        }
      }

      const nowIso = nowIsoInTz(nextCalendar.iana_timezone);
      const changes = recalculateActiveItems(
        itemsRef.current,
        rulesByTracker,
        nextCalendar,
        nowIso
      );
      if (changes.length === 0) return 0;

      const changeMap = new Map(changes.map((c) => [c.itemId, c]));
      const snapshots: Item[] = [];
      const updatedItems: Item[] = [];
      const events: ItemEvent[] = [];
      const actor = settingsRef.current.active_operator;

      for (const item of itemsRef.current) {
        const change = changeMap.get(item.id);
        if (!change) continue;
        snapshots.push(structuredClone(item));
        updatedItems.push({
          ...item,
          sla_due_at: change.newDueAt,
          updated_at: nowIso,
        });
        events.push({
          id: generateUuid(),
          item_id: item.id,
          tracker_id: item.tracker_id,
          event_type: 'sla_recalculated',
          message: 'Recalculated SLA deadline after calendar change',
          actor_name: actor,
          payload_json: JSON.stringify({
            oldDueAt: change.oldDueAt,
            newDueAt: change.newDueAt,
          }),
          created_at: nowIso,
        });
      }

      await client.bulkUpdateItems(updatedItems, events);
      const updatedById = new Map(updatedItems.map((i) => [i.id, i]));
      setItems((prev) => prev.map((i) => updatedById.get(i.id) ?? i));
      for (const evt of events) {
        appendEventToCache(evt);
      }
      pushUndo({
        id: generateUuid(),
        label: `Recalculated ${updatedItems.length} SLA deadline${updatedItems.length === 1 ? '' : 's'}`,
        kind: 'update_items',
        snapshots,
      });

      return updatedItems.length;
    },
    [appendEventToCache, client, pushUndo]
  );

  const setActivePage = useCallback((page: WorkspacePage) => {
    setActivePageState(page);
    setStatusFilter(null);
    setSlaFilter(null);
    setFocusedIndex(-1);
    setCheckedIdsState(new Set());
    setSidebarOpen(false);
    if (page === 'board') {
      setViewModeState('kanban');
    } else if (page === 'all') {
      setViewModeState('table');
    }
  }, []);

  const setViewMode = useCallback((mode: 'table' | 'kanban') => {
    setViewModeState(mode);
    setActivePageState((prev) => {
      if (prev === 'all' && mode === 'kanban') return 'board';
      if (prev === 'board' && mode === 'table') return 'all';
      return prev;
    });
  }, []);

  const switchWorkspace = useCallback(
    (trackerId: string) => {
      const tracker = trackersRef.current.find((t) => t.id === trackerId);
      setActiveTrackerId(trackerId);
      setStatusFilter(null);
      setSlaFilter(null);
      setFocusedIndex(-1);
      setCheckedIdsState(new Set());
      setSidebarOpen(false);
      if (tracker && !tracker.traits.pipeline) {
        setViewModeState('table');
        setActivePageState((prev) => (prev === 'board' ? 'all' : prev));
      }
      if (tracker && !tracker.traits.sla) {
        setActivePageState((prev) => (prev === 'deadlines' ? 'all' : prev));
      }
      if (tracker && !tracker.traits.physical) {
        setActivePageState((prev) => (prev === 'print_queue' ? 'all' : prev));
      }
      setSettings((prev) => ({ ...prev, last_active_tracker_id: trackerId }));
      void client.setSetting('last_active_tracker_id', trackerId);
    },
    [client]
  );

  const switchRoute = useCallback(
    (route: 'briefing' | string) => {
      setStatusFilter(null);
      setSlaFilter(null);
      setFocusedIndex(-1);
      setCheckedIdsState(new Set());
      setSidebarOpen(false);
      if (route === 'briefing') {
        setActivePageState('briefing');
        return;
      }
      const tracker = trackersRef.current.find((t) => t.id === route);
      setActiveTrackerId(route);
      setActivePageState('all');
      if (tracker && !tracker.traits.pipeline) {
        setViewModeState('table');
      }
      setSettings((prev) => ({ ...prev, last_active_tracker_id: route }));
      void client.setSetting('last_active_tracker_id', route);
    },
    [client]
  );

  const toggleCheckedId = useCallback((id: string) => {
    setCheckedIdsState((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setCheckedIds = useCallback((ids: string[] | Set<string>) => {
    setCheckedIdsState(ids instanceof Set ? new Set(ids) : new Set(ids));
  }, []);

  const clearSelection = useCallback(() => {
    setCheckedIdsState(new Set());
  }, []);

  const updateSettings = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      await client.setSetting(key, value);
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    [client]
  );

  const setActiveOperator = useCallback(
    async (name: string | null) => {
      const trimmed = name ? name.trim() : null;
      await client.setSetting('active_operator', trimmed);
      setSettings((prev) => {
        const list =
          trimmed && !prev.operator_list.includes(trimmed)
            ? [...prev.operator_list, trimmed]
            : prev.operator_list;
        if (list !== prev.operator_list) {
          void client.setSetting('operator_list', list);
        }
        return {
          ...prev,
          active_operator: trimmed,
          operator_list: list,
        };
      });
    },
    [client]
  );

  const completeFirstRunSetup = useCallback(
    async (payload: FirstRunSetupPayload) => {
      const calendar = payload.calendarConfig ?? settingsRef.current.calendar_config;
      const nowIso = nowIsoInTz(calendar.iana_timezone);
      const operator = payload.operatorName.trim() || null;
      const operatorList = operator ? [operator] : [];

      const createdTrackers: Tracker[] = [];
      let selectedProfileKeys: string[] = [];
      let showOperatorSwitcher = false;

      if (payload.preset) {
        selectedProfileKeys = [payload.preset];
        if (payload.preset === 'custom') {
          const customTraits: TraitFlags = payload.traits ?? {
            pipeline: true,
            sla: false,
            physical: false,
            hierarchy: true,
            metrics: false,
          };
          const tracker = createCustomTracker(
            payload.workspaceName?.trim() || 'My Workspace',
            'prussian',
            customTraits,
            nowIso
          );
          tracker.sort_order = 0;
          await client.upsertTracker(tracker);
          createdTrackers.push(tracker);
          showOperatorSwitcher = customTraits.physical && customTraits.sla;
        } else {
          const preset = BLUEPRINT_PRESETS.find((p) => p.key === payload.preset);
          if (preset) {
            const effectiveTraits = payload.traits ?? preset.traits;
            const tracker = createTrackerFromPreset(
              payload.preset,
              payload.workspaceName?.trim() || preset.name,
              preset.ink,
              nowIso,
              { traits: effectiveTraits }
            );
            tracker.sort_order = 0;
            await client.upsertTracker(tracker);
            createdTrackers.push(tracker);
            showOperatorSwitcher =
              payload.preset === 'office_sla' ||
              (effectiveTraits.physical && effectiveTraits.sla);
          }
        }
      } else {
        const selected =
          payload.profiles && payload.profiles.length > 0
            ? payload.profiles
            : (['personal'] as PresetKey[]);
        selectedProfileKeys = selected;
        showOperatorSwitcher = selected.includes('office_sla');
        for (let i = 0; i < selected.length; i++) {
          const key = selected[i];
          const preset = BLUEPRINT_PRESETS.find((p) => p.key === key);
          if (!preset) continue;
          const tracker = createTrackerFromPreset(key, preset.name, preset.ink, nowIso);
          tracker.sort_order = i;
          await client.upsertTracker(tracker);
          createdTrackers.push(tracker);
        }
      }

      const createdItems: Item[] = [];
      if (payload.includeSamples) {
        for (const tracker of createdTrackers) {
          const sampleTitle = tracker.traits.sla
            ? 'Sample permit review @3d'
            : tracker.traits.metrics
              ? 'Sample setup checklist @2pts'
              : 'Sample entry';
          const sampleStatus =
            tracker.statuses.find((s) => s.category === 'active') ?? tracker.statuses[0];
          const itemId = generateUuid();
          const tier = tracker.traits.sla ? tracker.sla_rules.tiers[0] : undefined;
          const startedAt = tier ? normalizeStartToWorkingMinute(nowIso, calendar) : null;
          const dueAt =
            tier && startedAt ? computeDueAt(startedAt, tier.workDays, calendar, []) : null;
          const cleanTitle = sampleTitle.replace(/\s*@\S+/g, '').trim();

          const draftItem: Item = {
            id: itemId,
            tracker_id: tracker.id,
            code: '',
            title: cleanTitle,
            status_id: sampleStatus?.id ?? 'active',
            priority: null,
            last_context_note: '',
            custom_values: {},
            searchable_values_text: '',
            points: tracker.traits.metrics ? 2 : null,
            sla_tier: tier?.key ?? null,
            sla_started_at: startedAt,
            sla_due_at: dueAt,
            sla_paused_at: null,
            sla_pause_intervals: [],
            sla_completed_at: null,
            is_archived: 0,
            deleted_at: null,
            created_at: nowIso,
            updated_at: nowIso,
          };
          const initEvt: ItemEvent = {
            id: generateUuid(),
            item_id: itemId,
            tracker_id: tracker.id,
            event_type: 'created',
            message: `Created sample "${cleanTitle}"`,
            actor_name: operator,
            payload_json: null,
            created_at: nowIso,
          };
          const persisted = await client.createItem(draftItem, initEvt);
          createdItems.push(persisted);
          if (persisted.code) {
            tracker.next_seq += 1;
          }
        }
      }

      const lastActiveTrackerId = createdTrackers[0]?.id ?? null;

      const writes: Array<Promise<unknown>> = [
        client.setSetting('setup_completed', true),
        client.setSetting('selected_profiles', selectedProfileKeys),
        client.setSetting('theme', payload.theme),
        client.setSetting('active_operator', operator),
        client.setSetting('operator_list', operatorList),
        client.setSetting('show_operator_switcher', showOperatorSwitcher),
        client.setSetting('last_active_tracker_id', lastActiveTrackerId),
      ];
      if (payload.calendarConfig) {
        writes.push(client.setSetting('calendar_config', payload.calendarConfig));
      }
      await Promise.all(writes);

      setSettings((prev) => ({
        ...prev,
        setup_completed: true,
        selected_profiles: selectedProfileKeys,
        theme: payload.theme,
        active_operator: operator,
        operator_list: operatorList,
        show_operator_switcher: showOperatorSwitcher,
        last_active_tracker_id: lastActiveTrackerId,
        calendar_config: payload.calendarConfig ?? prev.calendar_config,
      }));
      setTrackers(createdTrackers);
      setItems(createdItems);
      setActiveTrackerId(lastActiveTrackerId);
      setSetupCompleted(true);
      setActivePageState('briefing');
    },
    [client]
  );

  const createTracker = useCallback(
    async (tracker: Tracker) => {
      await client.upsertTracker(tracker);
      setTrackers((prev) => sortTrackers([...prev, tracker]));
    },
    [client]
  );

  const upsertTracker = useCallback(
    async (tracker: Tracker) => {
      await client.upsertTracker(tracker);
      setTrackers((prev) => {
        const exists = prev.some((t) => t.id === tracker.id);
        const next = exists
          ? prev.map((t) => (t.id === tracker.id ? tracker : t))
          : [...prev, tracker];
        return sortTrackers(next.filter((t) => t.deleted_at === null));
      });
    },
    [client]
  );

  const softDeleteTracker = useCallback(
    async (id: string) => {
      const nowIso = nowIsoInTz(settingsRef.current.calendar_config.iana_timezone);
      await client.softDeleteTracker(id, Date.now(), nowIso);
      const remaining = trackersRef.current.filter((t) => t.id !== id);
      const nextId = remaining[0]?.id ?? null;
      setTrackers(remaining);
      setItems((prev) => prev.filter((i) => i.tracker_id !== id));
      setActiveTrackerId((prev) => (prev === id ? nextId : prev));
      if (settingsRef.current.last_active_tracker_id === id) {
        setSettings((prev) => ({ ...prev, last_active_tracker_id: nextId }));
        void client.setSetting('last_active_tracker_id', nextId);
      }
      setActivePageState((prev) => (activeTrackerId === id && prev !== 'briefing' ? 'briefing' : prev));
    },
    [client, activeTrackerId]
  );

  const restoreTracker = useCallback(
    async (id: string) => {
      const nowIso = nowIsoInTz(settingsRef.current.calendar_config.iana_timezone);
      await client.restoreTracker(id, nowIso);
      const [nextTrackers, nextItems] = await Promise.all([
        client.listTrackers(false),
        client.listAllActiveItems(),
      ]);
      setTrackers(sortTrackers(nextTrackers));
      setItems(nextItems);
    },
    [client]
  );

  const loadSubtasks = useCallback(
    async (itemId: string): Promise<Subtask[]> => {
      const list = await client.listSubtasks(itemId);
      setSubtasksByItemId((prev) => ({ ...prev, [itemId]: list }));
      return list;
    },
    [client]
  );

  const upsertSubtask = useCallback(
    async (subtask: Subtask) => {
      await client.upsertSubtask(subtask);
      setSubtasksByItemId((prev) => {
        const existing = prev[subtask.item_id] ?? [];
        const found = existing.some((s) => s.id === subtask.id);
        const next = found
          ? existing.map((s) => (s.id === subtask.id ? subtask : s))
          : [...existing, subtask];
        return {
          ...prev,
          [subtask.item_id]: next
            .filter((s) => s.deleted_at === null)
            .sort((a, b) => a.sort_order - b.sort_order),
        };
      });
    },
    [client]
  );

  const softDeleteSubtask = useCallback(
    async (id: string, itemId: string) => {
      const nowIso = nowIsoInTz(settingsRef.current.calendar_config.iana_timezone);
      await client.softDeleteSubtask(id, Date.now(), nowIso);
      setSubtasksByItemId((prev) => ({
        ...prev,
        [itemId]: (prev[itemId] ?? []).filter((s) => s.id !== id),
      }));
    },
    [client]
  );

  const loadEvents = useCallback(
    async (itemId: string): Promise<ItemEvent[]> => {
      const list = await client.listEvents(itemId);
      setEventsByItemId((prev) => ({ ...prev, [itemId]: list }));
      return list;
    },
    [client]
  );

  const unlockApp = useCallback(
    async (passphrase: string): Promise<boolean> => {
      const ok = await client.verifyLocalLock(passphrase);
      if (ok) {
        setLocked(false);
      }
      return ok;
    },
    [client]
  );

  const lockApp = useCallback(() => {
    if (settingsRef.current.local_lock.enabled) {
      setLocked(true);
      void client.lockApp?.().catch(() => {});
    }
  }, [client]);

  const dismissStampHud = useCallback(() => {
    setStampHud(null);
  }, []);

  const dismissUndoToast = useCallback(() => {
    setUndoStack([]);
  }, []);

  const value = useMemo<FolioContextValue>(
    () => ({
      client,
      ready,
      setupCompleted,
      locked,
      vaultInfo,
      settings,
      trackers,
      items,
      subtasksByItemId,
      eventsByItemId,
      activeRoute,
      activeTrackerId,
      activePage,
      viewMode,
      selectedItemId,
      checkedIds,
      focusedIndex,
      undoStack,
      stampHud,
      activeModal,
      searchQuery,
      statusFilter,
      slaFilter,
      activeTracker,
      isSidebarOpen,
      printBatchItemIds,

      createItemFromCapture,
      updateItem,
      setItemStatus,
      bulkSetStatus,
      remapAndDeleteStatus,
      updateContextNote,
      toggleSlaPause,
      softDeleteItems,
      restoreItems,
      undoLastAction,
      recalculateCalendarSla,

      switchRoute,
      setActivePage,
      switchWorkspace,
      setViewMode,
      setSelectedItemId,
      toggleCheckedId,
      setCheckedIds,
      clearSelection,
      setFocusedIndex,
      setSearchQuery,
      setStatusFilter,
      setSlaFilter,
      setActiveModal,
      setActiveOperator,
      updateSettings,
      completeFirstRunSetup,

      createTracker,
      upsertTracker,
      softDeleteTracker,
      restoreTracker,

      loadSubtasks,
      upsertSubtask,
      softDeleteSubtask,
      loadEvents,

      unlockApp,
      lockApp,
      refreshFromDisk,
      dismissStampHud,
      dismissUndoToast,
      setSidebarOpen,
      setPrintBatchItemIds,
    }),
    [
      client,
      ready,
      setupCompleted,
      locked,
      vaultInfo,
      settings,
      trackers,
      items,
      subtasksByItemId,
      eventsByItemId,
      activeRoute,
      activeTrackerId,
      activePage,
      viewMode,
      selectedItemId,
      checkedIds,
      focusedIndex,
      undoStack,
      stampHud,
      activeModal,
      searchQuery,
      statusFilter,
      slaFilter,
      activeTracker,
      isSidebarOpen,
      printBatchItemIds,
      createItemFromCapture,
      updateItem,
      setItemStatus,
      bulkSetStatus,
      remapAndDeleteStatus,
      updateContextNote,
      toggleSlaPause,
      softDeleteItems,
      restoreItems,
      undoLastAction,
      recalculateCalendarSla,
      switchRoute,
      setActivePage,
      switchWorkspace,
      setViewMode,
      toggleCheckedId,
      setCheckedIds,
      clearSelection,
      setActiveOperator,
      updateSettings,
      completeFirstRunSetup,
      createTracker,
      upsertTracker,
      softDeleteTracker,
      restoreTracker,
      loadSubtasks,
      upsertSubtask,
      softDeleteSubtask,
      loadEvents,
      unlockApp,
      lockApp,
      refreshFromDisk,
      dismissStampHud,
      dismissUndoToast,
    ]
  );

  return createElement(FolioContext.Provider, { value }, children);
}

export function useFolio(): FolioContextValue {
  const ctx = useContext(FolioContext);
  if (!ctx) {
    throw new Error('useFolio must be used within a FolioProvider');
  }
  return ctx;
}
