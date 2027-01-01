import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from '../../core/presets';
import type {
  AppSettings,
  Item,
  ItemEvent,
  StorageClient,
  StorageDiagnostics,
  Subtask,
  Tracker,
  VaultInfo,
} from '../../core/types';
import { FolioProvider, useFolio, type ActiveModal } from '../../state/folio-store';
import { ExcelExportModal } from './ExcelExportModal';
import { HtmlReportModal } from './HtmlReportModal';
import { NewTrackerModal } from './NewTrackerModal';
import { SettingsModal } from './SettingsModal';
import { TrackerSettingsModal } from './TrackerSettingsModal';
import { WorkingCalendarModal } from './WorkingCalendarModal';

const mockOpen = vi.fn();
const mockSave = vi.fn();

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: (...args: unknown[]) => mockOpen(...args),
  save: (...args: unknown[]) => mockSave(...args),
}));

interface MockSeed {
  settings?: Partial<AppSettings>;
  trackers?: Tracker[];
  items?: Item[];
  subtasks?: Subtask[];
  events?: ItemEvent[];
  vaultInfo?: VaultInfo;
  diagnostics?: StorageDiagnostics;
  lockEnabled?: boolean;
}

function createMockClient(seed?: MockSeed) {
  const settings: Record<string, unknown> = {
    setup_completed: true,
    calendar_config: structuredClone(DEFAULT_CALENDAR_CONFIG),
    operator_list: ['Maria S.', 'Juan D.'],
    active_operator: 'Maria S.',
    global_hotkey: 'Alt+Shift+Space',
    theme: 'light',
    density: 'compact',
    ...(seed?.settings ?? {}),
  };

  let trackers: Tracker[] = (seed?.trackers ?? []).map((t) => structuredClone(t));
  let items: Item[] = (seed?.items ?? []).map((i) => structuredClone(i));
  const subtasks: Subtask[] = (seed?.subtasks ?? []).map((s) => structuredClone(s));
  const events: ItemEvent[] = (seed?.events ?? []).map((e) => structuredClone(e));
  let lockEnabled = seed?.lockEnabled ?? false;

  const vaultInfo: VaultInfo = seed?.vaultInfo ?? {
    vault_path: 'C:\\Users\\Test\\Documents\\Folio_Vault',
    db_path: 'C:\\Users\\Test\\Documents\\Folio_Vault\\core.sqlite',
    is_portable: false,
    exists: true,
  };

  const diagnostics: StorageDiagnostics = seed?.diagnostics ?? {
    vault_path: vaultInfo.vault_path,
    db_path: vaultInfo.db_path,
    schema_version: 2,
    db_size_bytes: 245760,
    backup_count: 3,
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
      if (idx >= 0) trackers[idx] = structuredClone(tracker);
      else trackers.push(structuredClone(tracker));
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
    listAllActiveItems: vi.fn(async () =>
      items
        .filter((i) => i.deleted_at === null && i.is_archived === 0)
        .map((i) => structuredClone(i))
    ),
    createItem: vi.fn(async (item, initialEvent) => {
      const next = structuredClone(item);
      items.push(next);
      events.push(structuredClone(initialEvent));
      return next;
    }),
    updateItem: vi.fn(async (item, event) => {
      const idx = items.findIndex((i) => i.id === item.id);
      if (idx >= 0) items[idx] = structuredClone(item);
      else items.push(structuredClone(item));
      if (event) events.push(structuredClone(event));
    }),
    bulkUpdateItems: vi.fn(async (updatedItems, newEvents) => {
      for (const updated of updatedItems) {
        const idx = items.findIndex((i) => i.id === updated.id);
        if (idx >= 0) items[idx] = structuredClone(updated);
        else items.push(structuredClone(updated));
      }
      for (const evt of newEvents) events.push(structuredClone(evt));
    }),
    softDeleteItems: vi.fn(async (ids, deletedAtMs, nowIso) => {
      const set = new Set(ids);
      items = items.map((i) =>
        set.has(i.id) ? { ...i, is_archived: 1, deleted_at: deletedAtMs, updated_at: nowIso } : i
      );
    }),
    restoreItems: vi.fn(async (ids, nowIso) => {
      const set = new Set(ids);
      items = items.map((i) =>
        set.has(i.id) ? { ...i, is_archived: 0, deleted_at: null, updated_at: nowIso } : i
      );
    }),

    listSubtasks: vi.fn(async (itemId) =>
      subtasks.filter((s) => s.item_id === itemId && s.deleted_at === null)
    ),
    listSubtasksForTracker: vi.fn(async (trackerId) => {
      const activeIds = new Set(
        items
          .filter((i) => i.tracker_id === trackerId && i.deleted_at === null && i.is_archived === 0)
          .map((i) => i.id)
      );
      return subtasks.filter((s) => activeIds.has(s.item_id) && s.deleted_at === null);
    }),
    upsertSubtask: vi.fn(async () => {}),
    softDeleteSubtask: vi.fn(async () => {}),

    listEvents: vi.fn(async (itemId) => events.filter((e) => e.item_id === itemId)),
    listEventsForTracker: vi.fn(async (trackerId) => {
      const activeIds = new Set(
        items
          .filter((i) => i.tracker_id === trackerId && i.deleted_at === null && i.is_archived === 0)
          .map((i) => i.id)
      );
      return events.filter((e) => e.tracker_id === trackerId && activeIds.has(e.item_id));
    }),
    appendEvent: vi.fn(async (event) => {
      events.push(structuredClone(event));
    }),

    searchFts: vi.fn(async () => []),
    purgeTrashOlderThan: vi.fn(async () => 2),

    exportFolioArchive: vi.fn(async () => {}),
    importFolioArchive: vi.fn(async () => {}),
    exportPatchFile: vi.fn(async () => {}),
    importPatchFile: vi.fn(async () => ({
      trackersUpserted: 0,
      itemsUpserted: 1,
      subtasksUpserted: 0,
      eventsInserted: 1,
      codeCollisions: [],
    })),
    exportTextFile: vi.fn(async () => {}),
    exportXlsxFile: vi.fn(async () => {}),
    readTextFile: vi.fn(async () => ''),

    setLocalLock: vi.fn(async () => {
      lockEnabled = true;
    }),
    verifyLocalLock: vi.fn(async () => true),
    clearLocalLock: vi.fn(async () => {
      lockEnabled = false;
    }),
    getLockState: vi.fn(async () => ({
      enabled: lockEnabled,
      auto_lock_minutes: 15,
    })),

    getStorageDiagnostics: vi.fn(async () => ({ ...diagnostics })),
    setGlobalHotkey: vi.fn(async () => {}),
    notifyItemsChanged: vi.fn(async () => {}),
  };

  return { client, events, getItems: () => items, getTrackers: () => trackers };
}

function ModalHarness({
  initialModal,
}: {
  initialModal: ActiveModal;
}) {
  const { ready, setActiveModal, activeModal } = useFolio();

  if (!ready) return <div>loading</div>;

  return (
    <div>
      <button
        type="button"
        data-testid="open-initial-modal"
        onClick={() => setActiveModal(initialModal)}
      >
        Open
      </button>
      <div data-testid="active-modal-type">{activeModal?.type ?? 'none'}</div>
      <NewTrackerModal />
      <TrackerSettingsModal />
      <SettingsModal />
      <WorkingCalendarModal />
      <HtmlReportModal />
      <ExcelExportModal />
    </div>
  );
}

function renderWithModal(seed: MockSeed, modal: ActiveModal) {
  const mock = createMockClient(seed);
  render(
    <FolioProvider client={mock.client}>
      <ModalHarness initialModal={modal} />
    </FolioProvider>
  );
  return mock;
}

async function openInitialModal() {
  const btn = await screen.findByTestId('open-initial-modal');
  fireEvent.click(btn);
}

function makeSampleTracker() {
  return createTrackerFromPreset(
    'office_sla',
    'Permits & Licenses',
    'terracotta',
    '2026-12-27T09:00:00+08:00'
  );
}

function makeSampleItem(trackerId: string, statusId: string, overrides?: Partial<Item>): Item {
  return {
    id: overrides?.id ?? 'item-1',
    tracker_id: trackerId,
    code: overrides?.code ?? 'D1-001',
    title: overrides?.title ?? 'Business Permit Renewal',
    status_id: statusId,
    priority: 'normal',
    last_context_note: 'Waiting for tax clearance',
    custom_values: { fld_applicant: 'Maria Santos' },
    searchable_values_text: 'Maria Santos',
    points: null,
    sla_tier: '3d',
    sla_started_at: '2026-12-21T09:00:00+08:00',
    sla_due_at: '2026-12-24T09:00:00+08:00',
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: '2026-12-21T09:00:00+08:00',
    updated_at: '2026-12-21T09:00:00+08:00',
    ...overrides,
  };
}

describe('Modals', () => {
  beforeEach(() => {
    mockOpen.mockReset();
    mockSave.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('NewTrackerModal creates a tracker from preset with chosen ink and name', async () => {
    const mock = renderWithModal({}, { type: 'new_tracker' });
    await openInitialModal();

    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Software & Dev Work/i }));
    fireEvent.change(screen.getByLabelText(/Tracker Name/i), {
      target: { value: 'Backend Bugs' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Pine/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Tracker/i }));

    await waitFor(() => {
      expect(mock.client.upsertTracker).toHaveBeenCalledTimes(1);
    });
    const created = (mock.client.upsertTracker as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as Tracker;
    expect(created.name).toBe('Backend Bugs');
    expect(created.ink).toBe('pine');
    expect(created.traits.metrics).toBe(true);
  });

  it('TrackerSettingsModal blocks direct deletion of a status with active items until remapped (Review Focus #4)', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review');

    const mock = renderWithModal(
      { trackers: [tracker], items: [item] },
      { type: 'tracker_settings', trackerId: tracker.id }
    );
    await openInitialModal();

    // Find the status row for "In Review" which holds 1 active item.
    const reviewRow = screen.getByTestId('status-row-review');
    fireEvent.click(within(reviewRow).getByRole('button', { name: /Remove/i }));

    // Status MUST NOT be removed directly — remap prompt must appear.
    expect(screen.getByTestId('status-row-review')).toBeTruthy();
    expect(screen.getByText(/1 active item/i)).toBeTruthy();

    const targetSelect = screen.getByLabelText(/Move items from In Review to/i);
    fireEvent.change(targetSelect, { target: { value: 'received' } });

    fireEvent.click(screen.getByRole('button', { name: /Remap & Delete/i }));

    await waitFor(() => {
      expect(mock.client.bulkUpdateItems).toHaveBeenCalledTimes(1);
    });
    expect(mock.client.upsertTracker).toHaveBeenCalled();

    const updatedItems = mock.getItems();
    expect(updatedItems[0].status_id).toBe('received');
    expect(mock.events.some((e) => e.event_type === 'status_changed')).toBe(true);
    expect(
      mock.getTrackers()[0].statuses.some((s) => s.id === 'review')
    ).toBe(false);
  });

  it('TrackerSettingsModal toggles traits, edits SLA tiers, manages custom fields, and exports .blueprint.json without items', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review', {
      title: 'Private Citizen Record',
    });
    mockSave.mockResolvedValue('C:\\Temp\\permits.blueprint.json');

    const mock = renderWithModal(
      { trackers: [tracker], items: [item] },
      { type: 'tracker_settings', trackerId: tracker.id }
    );
    await openInitialModal();

    // Toggle Metrics trait ON
    const metricsToggle = screen.getByLabelText(/Metrics \/ Points/i);
    fireEvent.click(metricsToggle);

    // Add a custom SLA tier
    fireEvent.click(screen.getByRole('button', { name: /Add SLA Tier/i }));
    const tierLabelInputs = screen.getAllByLabelText(/Tier label/i);
    fireEvent.change(tierLabelInputs[tierLabelInputs.length - 1], {
      target: { value: 'Express (1d)' },
    });

    // Add a custom field
    fireEvent.click(screen.getByRole('button', { name: /Add Field/i }));
    const fieldLabelInputs = screen.getAllByLabelText(/Field label/i);
    fireEvent.change(fieldLabelInputs[fieldLabelInputs.length - 1], {
      target: { value: 'Reference No.' },
    });

    // Export .blueprint.json
    fireEvent.click(screen.getByRole('button', { name: /Export Template/i }));

    await waitFor(() => {
      expect(mock.client.exportTextFile).toHaveBeenCalledTimes(1);
    });
    const [destPath, content] = (mock.client.exportTextFile as ReturnType<typeof vi.fn>)
      .mock.calls[0] as [string, string];
    expect(destPath).toBe('C:\\Temp\\permits.blueprint.json');
    const parsed = JSON.parse(content) as Record<string, unknown>;
    expect(parsed.format).toBe('folio-blueprint');
    expect(content).not.toContain('Private Citizen Record');
    expect(content).not.toContain('D1-001');
    expect(content).not.toContain('"items"');

    // Save tracker settings
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    await waitFor(() => {
      expect(mock.client.upsertTracker).toHaveBeenCalled();
    });
    const saved = mock.getTrackers()[0];
    expect(saved.traits.metrics).toBe(true);
    expect(saved.sla_rules.tiers.some((t) => t.label === 'Express (1d)')).toBe(true);
    expect(saved.custom_fields.some((f) => f.label === 'Reference No.')).toBe(true);
  });

  it('TrackerSettingsModal resets busy state after archiving a tracker so Save Changes stays enabled', async () => {
    const trackerA = makeSampleTracker();
    const trackerB = createTrackerFromPreset(
      'software',
      'Core API',
      'prussian',
      '2026-12-27T09:05:00+08:00'
    );

    const mock = createMockClient({ trackers: [trackerA, trackerB] });

    function ReopenHarness() {
      const { ready, setActiveModal } = useFolio();
      if (!ready) return <div>loading</div>;
      return (
        <div>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'tracker_settings', trackerId: trackerA.id })}
          >
            Open A
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'tracker_settings', trackerId: trackerB.id })}
          >
            Open B
          </button>
          <TrackerSettingsModal />
        </div>
      );
    }

    render(
      <FolioProvider client={mock.client}>
        <ReopenHarness />
      </FolioProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open A' }));
    fireEvent.click(screen.getByRole('button', { name: /^Archive Tracker$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Archive/i }));

    await waitFor(() => {
      expect(mock.client.softDeleteTracker).toHaveBeenCalledWith(
        trackerA.id,
        expect.any(Number),
        expect.any(String)
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open B' }));
    const saveBtn = await screen.findByRole('button', { name: /^Save Changes$/i });
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('button', { name: /Saving\.\.\./i })).toBeNull();

    fireEvent.change(screen.getByLabelText(/^Name$/i), { target: { value: 'Core API v2' } });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mock.client.upsertTracker).toHaveBeenCalledWith(
        expect.objectContaining({ id: trackerB.id, name: 'Core API v2' })
      );
    });
  });

  it('WorkingCalendarModal toggles weekdays, lunch break, adds partial-day suspension, and recalculates SLA', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review', {
      sla_started_at: '2026-12-21T09:00:00+08:00',
      sla_due_at: '2026-12-24T09:00:00+08:00',
    });

    const mock = renderWithModal(
      { trackers: [tracker], items: [item] },
      { type: 'working_calendar' }
    );
    await openInitialModal();

    // Toggle Saturday ON
    const satBtn = screen.getByRole('button', { name: 'Sat' });
    fireEvent.click(satBtn);
    expect(satBtn.getAttribute('aria-pressed')).toBe('true');

    // Toggle lunch break OFF
    const lunchToggle = screen.getByLabelText(/Include lunch break/i);
    fireEvent.click(lunchToggle);

    // Add partial-day suspension
    fireEvent.change(screen.getByLabelText(/Holiday or suspension label/i), {
      target: { value: 'Typhoon Afternoon Suspension' },
    });
    fireEvent.change(screen.getByLabelText(/Start date/i), {
      target: { value: '2026-12-22' },
    });
    fireEvent.change(screen.getByLabelText(/Start time/i), {
      target: { value: '13:00' },
    });
    fireEvent.change(screen.getByLabelText(/End time/i), {
      target: { value: '17:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add Entry/i }));

    expect(screen.getByText(/Typhoon Afternoon Suspension/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Apply & Recalculate/i }));

    await waitFor(() => {
      expect(mock.client.setSetting).toHaveBeenCalledWith(
        'calendar_config',
        expect.objectContaining({
          lunch_break: null,
          work_days: expect.arrayContaining([1, 2, 3, 4, 5, 6]),
          holidays: expect.arrayContaining([
            expect.objectContaining({
              date: '2026-12-22',
              start_time: '13:00',
              end_time: '17:00',
              label: 'Typhoon Afternoon Suspension',
            }),
          ]),
        })
      );
    });
  });

  it('SettingsModal shows all 6 tabs, Move vs Open prompt, screen-lock disclaimer, Empty Trash, and Advanced Storage Info', async () => {
    mockOpen.mockResolvedValue('D:\\NewVault');
    const mock = renderWithModal({}, { type: 'app_settings' });
    await openInitialModal();

    // All 6 calm tabs exist
    expect(screen.getByRole('tab', { name: /General/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Vault & Backups/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Shared Desk/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Working Calendar/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Privacy Lock/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Trash & Maintenance/i })).toBeTruthy();

    // Vault & Backups -> Change Vault Folder -> Move vs Open prompt
    fireEvent.click(screen.getByRole('tab', { name: /Vault & Backups/i }));
    fireEvent.click(screen.getByRole('button', { name: /Change Vault Folder/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Move my current vault there/i })
      ).toBeTruthy();
    });
    expect(
      screen.getByRole('button', { name: /Open \/ start a vault at that folder/i })
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Move my current vault there/i }));
    await waitFor(() => {
      expect(mock.client.changeVaultFolder).toHaveBeenCalledWith('D:\\NewVault', 'move');
    });

    // Privacy Lock disclaimer
    fireEvent.click(screen.getByRole('tab', { name: /Privacy Lock/i }));
    expect(screen.getByText(/NOT disk encryption/i)).toBeTruthy();
    expect(screen.getByText(/casual screen lock/i)).toBeTruthy();

    // Trash & Maintenance -> Empty Trash + Advanced Storage Info
    fireEvent.click(screen.getByRole('tab', { name: /Trash & Maintenance/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /Empty Trash \(Older than 30 Days\)/i })
    );
    await waitFor(() => {
      expect(mock.client.purgeTrashOlderThan).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /Advanced Storage Info/i }));
    await waitFor(() => {
      expect(mock.client.getStorageDiagnostics).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText(/core\.sqlite/i)).toBeTruthy();
    expect(screen.getByText(/245760|240/)).toBeTruthy();
  });

  it('HtmlReportModal toggles Include Chain of Custody Log and exports HTML file', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review');
    const event: ItemEvent = {
      id: 'evt-1',
      item_id: item.id,
      tracker_id: tracker.id,
      event_type: 'created',
      message: 'Created record D1-001',
      actor_name: 'Maria S.',
      payload_json: null,
      created_at: '2026-12-21T09:00:00+08:00',
    };
    mockSave.mockResolvedValue('C:\\Temp\\report.html');

    const mock = renderWithModal(
      { trackers: [tracker], items: [item], events: [event] },
      { type: 'html_report', trackerId: tracker.id }
    );
    await openInitialModal();

    const auditCheckbox = screen.getByLabelText(/Include Chain of Custody Log/i);
    fireEvent.click(auditCheckbox);

    fireEvent.click(screen.getByRole('button', { name: /Export HTML Report/i }));

    await waitFor(() => {
      expect(mock.client.exportTextFile).toHaveBeenCalledTimes(1);
    });
    const [destPath, html] = (mock.client.exportTextFile as ReturnType<typeof vi.fn>)
      .mock.calls[0] as [string, string];
    expect(destPath).toBe('C:\\Temp\\report.html');
    expect(html).toContain('Business Permit Renewal');
    expect(html).toContain('Chain of Custody');
    expect(html).toContain('Created record D1-001');
  });

  it('TrackerSettingsModal discards unsaved edits when cancelled and reopened on the same tracker', async () => {
    const tracker = { ...makeSampleTracker(), name: 'Original Desk' };
    renderWithModal(
      { trackers: [tracker] },
      { type: 'tracker_settings', trackerId: tracker.id }
    );
    await openInitialModal();

    const nameInput = screen.getByLabelText(/^Name$/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Original Desk');
    fireEvent.change(nameInput, { target: { value: 'Unsaved Edit' } });
    expect(nameInput.value).toBe('Unsaved Edit');

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(screen.getByTestId('active-modal-type').textContent).toBe('none');
    });

    fireEvent.click(screen.getByTestId('open-initial-modal'));
    await waitFor(() => {
      expect((screen.getByLabelText(/^Name$/i) as HTMLInputElement).value).toBe('Original Desk');
    });
  });

  it('ExcelExportModal renames header, adds blank column, persists layout, and calls exportXlsxFile', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review');
    mockSave.mockResolvedValue('C:\\Temp\\permits.xlsx');

    const mock = renderWithModal(
      { trackers: [tracker], items: [item] },
      { type: 'excel_export', trackerId: tracker.id }
    );
    await openInitialModal();

    fireEvent.change(screen.getByLabelText('Header label for builtin:code'), {
      target: { value: 'Control No.' },
    });
    fireEvent.click(screen.getByRole('button', { name: '+ Blank Column' }));
    fireEvent.click(screen.getByRole('button', { name: /^Export \.xlsx$/i }));

    await waitFor(() => {
      expect(mock.client.exportXlsxFile).toHaveBeenCalledTimes(1);
    });
    expect(mock.client.setSetting).toHaveBeenCalledWith(
      'excel_export_configs',
      expect.objectContaining({
        [tracker.id]: expect.objectContaining({
          columns: expect.arrayContaining([
            expect.objectContaining({ id: 'builtin:code', label: 'Control No.' }),
            expect.objectContaining({ kind: 'blank', label: 'Remarks' }),
          ]),
        }),
      })
    );

    const [destPath, workbook] = (mock.client.exportXlsxFile as ReturnType<typeof vi.fn>)
      .mock.calls[0] as [string, { sheets: Array<{ columns: Array<{ header: string }> }> }];
    expect(destPath).toBe('C:\\Temp\\permits.xlsx');
    const headers = workbook.sheets[0].columns.map((c) => c.header);
    expect(headers).toContain('Control No.');
    expect(headers).toContain('Remarks');
  });

  it('ExcelExportModal skips persisting layout or loading events when Save dialog is cancelled', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review');
    mockSave.mockResolvedValue(null);

    const mock = renderWithModal(
      { trackers: [tracker], items: [item] },
      { type: 'excel_export', trackerId: tracker.id }
    );
    await openInitialModal();

    fireEvent.click(screen.getByLabelText(/Include Chain of Custody/i));
    fireEvent.click(screen.getByRole('button', { name: /^Export \.xlsx$/i }));

    await waitFor(() => {
      expect(mockSave).toHaveBeenCalledTimes(1);
    });
    expect(mock.client.setSetting).not.toHaveBeenCalledWith('excel_export_configs', expect.anything());
    expect(mock.client.listEventsForTracker).not.toHaveBeenCalled();
    expect(mock.client.listSubtasksForTracker).not.toHaveBeenCalled();
    expect(mock.client.exportXlsxFile).not.toHaveBeenCalled();
  });

  it('ExcelExportModal exports Fixed column and Audit Log sheet using tracker-scoped batch queries', async () => {
    const tracker = makeSampleTracker();
    const item = makeSampleItem(tracker.id, 'review');
    const event: ItemEvent = {
      id: 'evt-batch-1',
      item_id: item.id,
      tracker_id: tracker.id,
      event_type: 'created',
      message: 'Logged permit request',
      actor_name: 'Maria S.',
      payload_json: null,
      created_at: '2026-12-21T09:00:00+08:00',
    };
    mockSave.mockResolvedValue('C:\\Temp\\permits-audit.xlsx');

    const mock = renderWithModal(
      { trackers: [tracker], items: [item], events: [event] },
      { type: 'excel_export', trackerId: tracker.id }
    );
    await openInitialModal();

    fireEvent.click(screen.getByRole('button', { name: '+ Fixed Column' }));
    fireEvent.change(screen.getByLabelText('Fixed value for Office / Unit'), {
      target: { value: 'Permits Division' },
    });
    fireEvent.click(screen.getByLabelText(/Include Chain of Custody/i));
    fireEvent.click(screen.getByRole('button', { name: /^Export \.xlsx$/i }));

    await waitFor(() => {
      expect(mock.client.exportXlsxFile).toHaveBeenCalledTimes(1);
    });
    expect(mock.client.listSubtasksForTracker).toHaveBeenCalledTimes(1);
    expect(mock.client.listSubtasksForTracker).toHaveBeenCalledWith(tracker.id);
    expect(mock.client.listEventsForTracker).toHaveBeenCalledTimes(1);
    expect(mock.client.listEventsForTracker).toHaveBeenCalledWith(tracker.id);
    expect(mock.client.listSubtasks).not.toHaveBeenCalled();
    expect(mock.client.listEvents).not.toHaveBeenCalled();

    const [, workbook] = (mock.client.exportXlsxFile as ReturnType<typeof vi.fn>)
      .mock.calls[0] as [
      string,
      {
        sheets: Array<{
          name: string;
          columns: Array<{ header: string }>;
          rows: Array<Array<{ kind: string; value?: string }>>;
        }>;
      },
    ];
    expect(workbook.sheets).toHaveLength(2);
    const fixedIdx = workbook.sheets[0].columns.findIndex((c) => c.header === 'Office / Unit');
    expect(fixedIdx).toBeGreaterThanOrEqual(0);
    expect(workbook.sheets[0].rows[0][fixedIdx]).toEqual({
      kind: 'text',
      value: 'Permits Division',
    });
    expect(workbook.sheets[1].name).toBe('Audit Log');
    expect(workbook.sheets[1].rows[0].some((c) => c.value === 'Logged permit request')).toBe(true);

    // Row drag must stay disabled by default so input text selection works.
    const firstRow = document.querySelector('[data-col-row="true"]') as HTMLElement;
    expect(firstRow.draggable).toBe(false);
  });
});
