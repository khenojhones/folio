import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from '../core/presets';
import type {
  AppSettings,
  Item,
  ItemEvent,
  StorageClient,
  Subtask,
  Tracker,
  VaultInfo,
} from '../core/types';
import { FolioProvider, useFolio } from './folio-store';

function createMockClient(seed?: {
  settings?: Partial<AppSettings>;
  trackers?: Tracker[];
  items?: Item[];
  subtasks?: Subtask[];
  events?: ItemEvent[];
  vaultInfo?: VaultInfo;
  lockEnabled?: boolean;
}) {
  const settings: Record<string, unknown> = { ...(seed?.settings ?? {}) };
  let trackers: Tracker[] = (seed?.trackers ?? []).map((t) => structuredClone(t));
  let items: Item[] = (seed?.items ?? []).map((i) => structuredClone(i));
  let subtasks: Subtask[] = (seed?.subtasks ?? []).map((s) => structuredClone(s));
  const events: ItemEvent[] = (seed?.events ?? []).map((e) => structuredClone(e));
  let lockEnabled = seed?.lockEnabled ?? false;

  const vaultInfo: VaultInfo = seed?.vaultInfo ?? {
    vault_path: 'C:\\Users\\Test\\Documents\\Folio_Vault',
    db_path: 'C:\\Users\\Test\\Documents\\Folio_Vault\\core.sqlite',
    is_portable: false,
    exists: true,
  };

  const client: StorageClient = {
    getVaultInfo: vi.fn(async () => ({ ...vaultInfo })),
    openVaultFolder: vi.fn(async () => {}),
    changeVaultFolder: vi.fn(async (newPath) => ({ ...vaultInfo, vault_path: newPath })),
    checkVaultExists: vi.fn(async () => false),

    getAllSettings: vi.fn(async () => structuredClone(settings) as Partial<AppSettings>),
    setSetting: vi.fn(async (key, value) => {
      settings[key] = structuredClone(value);
    }),

    listTrackers: vi.fn(async (includeDeleted) =>
      trackers
        .filter((t) => includeDeleted || t.deleted_at === null)
        .map((t) => structuredClone(t))
    ),
    upsertTracker: vi.fn(async (tracker) => {
      const idx = trackers.findIndex((t) => t.id === tracker.id);
      if (idx >= 0) {
        trackers[idx] = structuredClone(tracker);
      } else {
        trackers.push(structuredClone(tracker));
      }
    }),
    softDeleteTracker: vi.fn(async (id, deletedAtMs, nowIso) => {
      trackers = trackers.map((t) =>
        t.id === id ? { ...t, is_archived: 1, deleted_at: deletedAtMs, updated_at: nowIso } : t
      );
    }),
    restoreTracker: vi.fn(async (id, nowIso) => {
      trackers = trackers.map((t) =>
        t.id === id ? { ...t, is_archived: 0, deleted_at: null, updated_at: nowIso } : t
      );
    }),

    listItems: vi.fn(async (trackerId, includeArchived, includeDeleted) =>
      items
        .filter((i) => i.tracker_id === trackerId)
        .filter((i) => includeDeleted || i.deleted_at === null)
        .filter((i) => includeArchived || i.is_archived === 0)
        .map((i) => structuredClone(i))
    ),
    listAllActiveItems: vi.fn(async () => {
      const activeTrackerIds = new Set(
        trackers.filter((t) => t.deleted_at === null).map((t) => t.id)
      );
      return items
        .filter((i) => i.deleted_at === null && i.is_archived === 0 && activeTrackerIds.has(i.tracker_id))
        .map((i) => structuredClone(i));
    }),
    createItem: vi.fn(async (item, initialEvent) => {
      const next = structuredClone(item);
      if (!next.code.trim()) {
        const tracker = trackers.find((t) => t.id === next.tracker_id);
        if (tracker && (tracker.traits.physical || tracker.vocabulary.codePrefix.trim())) {
          const prefix = tracker.vocabulary.codePrefix.trim() || 'ITM';
          next.code = `${prefix}-${String(tracker.next_seq).padStart(3, '0')}`;
          tracker.next_seq += 1;
        }
      }
      items.push(next);
      events.push(structuredClone(initialEvent));
      return structuredClone(next);
    }),
    updateItem: vi.fn(async (item, event) => {
      const idx = items.findIndex((i) => i.id === item.id);
      if (idx >= 0) {
        items[idx] = structuredClone(item);
      } else {
        items.push(structuredClone(item));
      }
      if (event) {
        events.push(structuredClone(event));
      }
    }),
    bulkUpdateItems: vi.fn(async (updatedItems, newEvents) => {
      for (const updated of updatedItems) {
        const idx = items.findIndex((i) => i.id === updated.id);
        if (idx >= 0) {
          items[idx] = structuredClone(updated);
        } else {
          items.push(structuredClone(updated));
        }
      }
      for (const evt of newEvents) {
        events.push(structuredClone(evt));
      }
    }),
    softDeleteItems: vi.fn(async (ids, deletedAtMs, nowIso, actorName) => {
      const idSet = new Set(ids);
      items = items.map((i) => {
        if (!idSet.has(i.id)) return i;
        events.push({
          id: `evt-del-${i.id}-${deletedAtMs}`,
          item_id: i.id,
          tracker_id: i.tracker_id,
          event_type: 'archived',
          message: 'Moved to Trash',
          actor_name: actorName,
          payload_json: null,
          created_at: nowIso,
        });
        return { ...i, is_archived: 1, deleted_at: deletedAtMs, updated_at: nowIso };
      });
    }),
    restoreItems: vi.fn(async (ids, nowIso, actorName) => {
      const idSet = new Set(ids);
      items = items.map((i) => {
        if (!idSet.has(i.id)) return i;
        events.push({
          id: `evt-res-${i.id}-${Date.now()}`,
          item_id: i.id,
          tracker_id: i.tracker_id,
          event_type: 'restored',
          message: 'Restored from Trash',
          actor_name: actorName,
          payload_json: null,
          created_at: nowIso,
        });
        return { ...i, is_archived: 0, deleted_at: null, updated_at: nowIso };
      });
    }),

    listSubtasks: vi.fn(async (itemId) =>
      subtasks
        .filter((s) => s.item_id === itemId && s.deleted_at === null)
        .map((s) => structuredClone(s))
    ),
    listSubtasksForTracker: vi.fn(async (trackerId) => {
      const activeIds = new Set(
        items
          .filter((i) => i.tracker_id === trackerId && i.deleted_at === null && i.is_archived === 0)
          .map((i) => i.id)
      );
      return subtasks
        .filter((s) => activeIds.has(s.item_id) && s.deleted_at === null)
        .map((s) => structuredClone(s));
    }),
    upsertSubtask: vi.fn(async (subtask) => {
      const idx = subtasks.findIndex((s) => s.id === subtask.id);
      if (idx >= 0) {
        subtasks[idx] = structuredClone(subtask);
      } else {
        subtasks.push(structuredClone(subtask));
      }
    }),
    softDeleteSubtask: vi.fn(async (id, deletedAtMs, nowIso) => {
      subtasks = subtasks.map((s) =>
        s.id === id ? { ...s, deleted_at: deletedAtMs, updated_at: nowIso } : s
      );
    }),

    listEvents: vi.fn(async (itemId) =>
      events
        .filter((e) => e.item_id === itemId)
        .map((e) => structuredClone(e))
    ),
    listEventsForTracker: vi.fn(async (trackerId) => {
      const activeIds = new Set(
        items
          .filter((i) => i.tracker_id === trackerId && i.deleted_at === null && i.is_archived === 0)
          .map((i) => i.id)
      );
      return events
        .filter((e) => e.tracker_id === trackerId && activeIds.has(e.item_id))
        .map((e) => structuredClone(e));
    }),
    appendEvent: vi.fn(async (event) => {
      events.push(structuredClone(event));
    }),

    searchFts: vi.fn(async () => []),
    purgeTrashOlderThan: vi.fn(async () => 0),

    exportFolioArchive: vi.fn(async () => {}),
    importFolioArchive: vi.fn(async () => {}),
    exportPatchFile: vi.fn(async () => {}),
    importPatchFile: vi.fn(async () => ({
      trackersUpserted: 0,
      itemsUpserted: 0,
      subtasksUpserted: 0,
      eventsInserted: 0,
      codeCollisions: [],
    })),
    exportTextFile: vi.fn(async () => {}),
    exportXlsxFile: vi.fn(async () => {}),
    readTextFile: vi.fn(async () => ''),

    setLocalLock: vi.fn(async () => {
      lockEnabled = true;
    }),
    verifyLocalLock: vi.fn(async (pass) => pass === '1234'),
    lockApp: vi.fn(async () => {}),
    clearLocalLock: vi.fn(async () => {
      lockEnabled = false;
    }),
    getLockState: vi.fn(async () => ({ enabled: lockEnabled, auto_lock_minutes: 15 })),

    getStorageDiagnostics: vi.fn(async () => ({
      vault_path: vaultInfo.vault_path,
      db_path: vaultInfo.db_path,
      schema_version: 1,
      db_size_bytes: 4096,
      backup_count: 1,
    })),
    setGlobalHotkey: vi.fn(async () => {}),
    notifyItemsChanged: vi.fn(async () => {}),
  };

  return {
    client,
    getEvents: () => events,
    getItems: () => items,
    getTrackers: () => trackers,
    getSettings: () => settings,
  };
}

function makeWrapper(client: StorageClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(FolioProvider, { client, children });
}

describe('folio-store', () => {
  it('createItemFromCapture computes sequential code, SLA due date, searchable values, actor stamp, StampHud when physical ON, and undo entry', async () => {
    const nowIso = '2026-12-28T10:00:00+08:00'; // Monday
    const officeTracker = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', nowIso);
    const softwareTracker = createTrackerFromPreset('software', 'Core App', 'indigo', nowIso);

    const mock = createMockClient({
      settings: {
        setup_completed: true,
        active_operator: 'Maria S.',
        calendar_config: {
          ...DEFAULT_CALENDAR_CONFIG,
          iana_timezone: 'Asia/Manila',
        },
      },
      trackers: [officeTracker, softwareTracker],
    });

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));

    let createdOffice: Item | null = null;
    await act(async () => {
      createdOffice = await result.current.createItemFromCapture(
        officeTracker.id,
        'Business Permit Renewal @7d @high',
        { fld_applicant: 'Acme Trading', fld_desk: 'Window 2' }
      );
    });

    expect(createdOffice).not.toBeNull();
    expect(createdOffice!.code).toBe('D1-001');
    expect(createdOffice!.title).toBe('Business Permit Renewal');
    expect(createdOffice!.sla_tier).toBe('7d');
    expect(createdOffice!.priority).toBe('high');
    expect(createdOffice!.sla_due_at).not.toBeNull();
    expect(createdOffice!.searchable_values_text).toBe('Acme Trading Window 2');
    expect(createdOffice!.searchable_values_text).not.toContain('fld_applicant');
    expect(result.current.stampHud).not.toBeNull();
    expect(result.current.stampHud?.code).toBe('D1-001');
    expect(result.current.undoStack.length).toBe(1);

    const officeEvents = mock.getEvents().filter((e) => e.item_id === createdOffice!.id);
    expect(officeEvents).toHaveLength(1);
    expect(officeEvents[0].event_type).toBe('created');
    expect(officeEvents[0].actor_name).toBe('Maria S.');

    // Tracker with physical OFF must NOT trigger StampHud
    act(() => result.current.dismissStampHud());
    let createdSoftware: Item | null = null;
    await act(async () => {
      createdSoftware = await result.current.createItemFromCapture(
        softwareTracker.id,
        'Fix login redirect @3pts'
      );
    });

    expect(createdSoftware).not.toBeNull();
    expect(createdSoftware!.points).toBe(3);
    expect(createdSoftware!.sla_due_at).toBeNull();
    expect(result.current.stampHud).toBeNull();
    expect(result.current.undoStack.length).toBe(2);
  });

  it('undoLastAction reverts status changes and appends a compensating reverted event without deleting history', async () => {
    const nowIso = '2026-12-28T10:00:00+08:00';
    const tracker = createTrackerFromPreset('office_sla', 'Records', 'prussian', nowIso);
    const mock = createMockClient({
      settings: {
        setup_completed: true,
        active_operator: 'J. Lim',
        calendar_config: { ...DEFAULT_CALENDAR_CONFIG, iana_timezone: 'Asia/Manila' },
      },
      trackers: [tracker],
    });

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));

    let item: Item | null = null;
    await act(async () => {
      item = await result.current.createItemFromCapture(tracker.id, 'Zoning Clearance @3d');
    });
    expect(item).not.toBeNull();
    const initialStatusId = item!.status_id;

    await act(async () => {
      await result.current.setItemStatus(item!.id, 'review');
    });

    expect(result.current.items.find((i) => i.id === item!.id)?.status_id).toBe('review');
    const eventCountBeforeUndo = mock.getEvents().filter((e) => e.item_id === item!.id).length;

    await act(async () => {
      await result.current.undoLastAction();
    });

    expect(result.current.items.find((i) => i.id === item!.id)?.status_id).toBe(initialStatusId);
    const eventsAfterUndo = mock.getEvents().filter((e) => e.item_id === item!.id);
    expect(eventsAfterUndo.length).toBe(eventCountBeforeUndo + 1);
    expect(eventsAfterUndo[eventsAfterUndo.length - 1].event_type).toBe('reverted');
    expect(eventsAfterUndo[eventsAfterUndo.length - 1].actor_name).toBe('J. Lim');
  });

  it('first-run setup with includeSamples: false creates zero items and saves staff/theme settings', async () => {
    const mock = createMockClient({
      settings: { setup_completed: false },
      trackers: [],
    });

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.setupCompleted).toBe(false);

    await act(async () => {
      await result.current.completeFirstRunSetup({
        profiles: ['office_sla', 'software'],
        operatorName: 'Maria S.',
        theme: 'dark',
        includeSamples: false,
      });
    });

    expect(result.current.setupCompleted).toBe(true);
    expect(result.current.trackers).toHaveLength(2);
    expect(result.current.items).toHaveLength(0);
    expect(result.current.settings.active_operator).toBe('Maria S.');
    expect(result.current.settings.theme).toBe('dark');
  });

  it('bypasses onboarding when an existing vault already contains trackers', async () => {
    const nowIso = '2026-12-28T10:00:00+08:00';
    const existing = createTrackerFromPreset('personal', 'My Tasks', 'pine', nowIso);
    const mock = createMockClient({
      settings: { setup_completed: false },
      trackers: [existing],
    });

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));

    expect(result.current.setupCompleted).toBe(true);
    expect(result.current.trackers).toHaveLength(1);
    expect(result.current.trackers[0].name).toBe('My Tasks');
  });

  it('remapAndDeleteStatus atomically remaps affected items and removes the old status', async () => {
    const nowIso = '2026-12-28T10:00:00+08:00';
    const tracker = createTrackerFromPreset('software', 'Engineering', 'indigo', nowIso);
    const mock = createMockClient({
      settings: { setup_completed: true, active_operator: 'Alex' },
      trackers: [tracker],
    });

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));

    let item: Item | null = null;
    await act(async () => {
      item = await result.current.createItemFromCapture(tracker.id, 'Investigate timeout');
    });
    await act(async () => {
      await result.current.setItemStatus(item!.id, 'in_review');
    });
    await act(async () => {
      await result.current.remapAndDeleteStatus(tracker.id, 'in_review', 'in_progress');
    });

    const updatedTracker = result.current.trackers.find((t) => t.id === tracker.id)!;
    expect(updatedTracker.statuses.some((s) => s.id === 'in_review')).toBe(false);
    expect(result.current.items.find((i) => i.id === item!.id)?.status_id).toBe('in_progress');
    const lastEvt = mock.getEvents().filter((e) => e.item_id === item!.id).at(-1);
    expect(lastEvt?.event_type).toBe('status_changed');
  });

  it('lockApp syncs Rust lock state via client.lockApp only when local lock is enabled', async () => {
    const enabledMock = createMockClient({
      settings: { setup_completed: true },
      lockEnabled: true,
    });
    const enabledHook = renderHook(() => useFolio(), { wrapper: makeWrapper(enabledMock.client) });
    await waitFor(() => expect(enabledHook.result.current.ready).toBe(true));

    await act(async () => {
      await enabledHook.result.current.unlockApp('1234');
    });
    expect(enabledHook.result.current.locked).toBe(false);

    act(() => {
      enabledHook.result.current.lockApp();
    });
    expect(enabledHook.result.current.locked).toBe(true);
    expect(enabledMock.client.lockApp).toHaveBeenCalledTimes(1);

    const disabledMock = createMockClient({
      settings: { setup_completed: true },
      lockEnabled: false,
    });
    const disabledHook = renderHook(() => useFolio(), {
      wrapper: makeWrapper(disabledMock.client),
    });
    await waitFor(() => expect(disabledHook.result.current.ready).toBe(true));

    act(() => {
      disabledHook.result.current.lockApp();
    });
    expect(disabledHook.result.current.locked).toBe(false);
    expect(disabledMock.client.lockApp).not.toHaveBeenCalled();
  });

  it('refreshFromDisk syncs lock state on vault change or syncLock option, not same-vault refresh', async () => {
    let lockEnabled = false;
    let currentVaultPath = 'C:\\VaultA';
    const mock = createMockClient({
      settings: { setup_completed: true },
      lockEnabled: false,
    });
    (mock.client.getLockState as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      enabled: lockEnabled,
      auto_lock_minutes: 15,
    }));
    (mock.client.getVaultInfo as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      vault_path: currentVaultPath,
      db_path: `${currentVaultPath}\\core.sqlite`,
      is_portable: false,
      exists: true,
    }));

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.locked).toBe(false);

    // Same vault refresh stays unlocked
    lockEnabled = true;
    await act(async () => {
      await result.current.refreshFromDisk();
    });
    expect(result.current.locked).toBe(false);

    // Explicit syncLock (e.g., after .folio archive restore) locks immediately
    await act(async () => {
      await result.current.refreshFromDisk({ syncLock: true });
    });
    expect(result.current.locked).toBe(true);

    // Unlock and switch to another vault whose lock is enabled -> locks immediately
    await act(async () => {
      await result.current.unlockApp('1234');
    });
    expect(result.current.locked).toBe(false);
    currentVaultPath = 'C:\\VaultB';
    await act(async () => {
      await result.current.refreshFromDisk();
    });
    expect(result.current.locked).toBe(true);
  });

  it('single-workspace first-run setup saves custom name, traits, and calendar, and auto-falls back disabled trait pages', async () => {
    const customCalendar = {
      ...DEFAULT_CALENDAR_CONFIG,
      work_days: [1, 2, 3, 4, 5, 6],
      work_start: '09:00',
      work_end: '18:00',
    };
    const mock = createMockClient({
      settings: { setup_completed: false },
      trackers: [],
    });

    const { result } = renderHook(() => useFolio(), { wrapper: makeWrapper(mock.client) });
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.completeFirstRunSetup({
        preset: 'software',
        workspaceName: 'Backend Team',
        traits: {
          pipeline: true,
          sla: true,
          physical: false,
          hierarchy: true,
          metrics: true,
        },
        calendarConfig: customCalendar,
        operatorName: 'Khen',
        theme: 'dark',
        includeSamples: false,
      });
    });

    expect(result.current.trackers).toHaveLength(1);
    const created = result.current.trackers[0];
    expect(created.name).toBe('Backend Team');
    expect(created.traits.sla).toBe(true);
    expect(created.traits.physical).toBe(false);
    expect(result.current.activeTracker?.id).toBe(created.id);
    expect(result.current.settings.calendar_config.work_start).toBe('09:00');

    // Navigate to Deadlines, then disable SLA -> auto-fallback to 'all'
    act(() => result.current.setActivePage('deadlines'));
    expect(result.current.activePage).toBe('deadlines');

    await act(async () => {
      await result.current.upsertTracker({
        ...created,
        traits: { ...created.traits, sla: false },
      });
    });
    await waitFor(() => expect(result.current.activePage).toBe('all'));
  });
});
