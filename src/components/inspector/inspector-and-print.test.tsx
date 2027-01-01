import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from '../../core/presets';
import { formatDisplayTimestamp } from '../../core/datetime';
import type {
  AppSettings,
  FtsSearchHit,
  Item,
  ItemEvent,
  StorageClient,
  Subtask,
  Tracker,
  VaultInfo,
} from '../../core/types';
import { FolioProvider, useFolio } from '../../state/folio-store';
import { ItemInspector } from './ItemInspector';
import { CommandPalette } from '../palette/CommandPalette';
import { ClaimStubPrintModal } from '../print/ClaimStubPrintModal';
import { BatchLabelsPrintModal } from '../print/BatchLabelsPrintModal';

const TZ = 'Asia/Manila';
const NOW_ISO = '2026-12-27T10:00:00+08:00';
const DUE_ISO = '2026-12-30T10:00:00+08:00';

function createMockClient(seed?: {
  settings?: Partial<AppSettings>;
  trackers?: Tracker[];
  items?: Item[];
  subtasks?: Subtask[];
  events?: ItemEvent[];
  ftsHits?: FtsSearchHit[];
  lockEnabled?: boolean;
}) {
  const settings: Record<string, unknown> = {
    setup_completed: true,
    calendar_config: DEFAULT_CALENDAR_CONFIG,
    active_operator: 'Maria S.',
    ...(seed?.settings ?? {}),
  };
  let trackers: Tracker[] = (seed?.trackers ?? []).map((t) => structuredClone(t));
  let items: Item[] = (seed?.items ?? []).map((i) => structuredClone(i));
  let subtasks: Subtask[] = (seed?.subtasks ?? []).map((s) => structuredClone(s));
  const events: ItemEvent[] = (seed?.events ?? []).map((e) => structuredClone(e));
  const ftsHits: FtsSearchHit[] = (seed?.ftsHits ?? []).map((h) => ({ ...h }));
  const lockEnabled = seed?.lockEnabled ?? false;

  const vaultInfo: VaultInfo = {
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
      trackers.filter((t) => includeDeleted || t.deleted_at === null).map((t) => structuredClone(t))
    ),
    upsertTracker: vi.fn(async (tracker) => {
      const idx = trackers.findIndex((t) => t.id === tracker.id);
      if (idx >= 0) trackers[idx] = structuredClone(tracker);
      else trackers.push(structuredClone(tracker));
    }),
    softDeleteTracker: vi.fn(async () => {}),
    restoreTracker: vi.fn(async () => {}),
    listItems: vi.fn(async (trackerId) =>
      items.filter((i) => i.tracker_id === trackerId && i.deleted_at === null).map((i) => structuredClone(i))
    ),
    listAllActiveItems: vi.fn(async () =>
      items.filter((i) => i.deleted_at === null && i.is_archived === 0).map((i) => structuredClone(i))
    ),
    createItem: vi.fn(async (item, evt) => {
      items.push(structuredClone(item));
      events.push(structuredClone(evt));
      return structuredClone(item);
    }),
    updateItem: vi.fn(async (item, evt) => {
      const idx = items.findIndex((i) => i.id === item.id);
      if (idx >= 0) items[idx] = structuredClone(item);
      if (evt) events.push(structuredClone(evt));
    }),
    bulkUpdateItems: vi.fn(async () => {}),
    softDeleteItems: vi.fn(async () => {}),
    restoreItems: vi.fn(async () => {}),
    listSubtasks: vi.fn(async (itemId) =>
      subtasks
        .filter((s) => s.item_id === itemId && s.deleted_at === null)
        .sort((a, b) => a.sort_order - b.sort_order)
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
        .sort((a, b) => a.item_id.localeCompare(b.item_id) || a.sort_order - b.sort_order)
        .map((s) => structuredClone(s));
    }),
    upsertSubtask: vi.fn(async (subtask) => {
      const idx = subtasks.findIndex((s) => s.id === subtask.id);
      if (idx >= 0) subtasks[idx] = structuredClone(subtask);
      else subtasks.push(structuredClone(subtask));
    }),
    softDeleteSubtask: vi.fn(async (id, deletedAtMs) => {
      subtasks = subtasks.map((s) => (s.id === id ? { ...s, deleted_at: deletedAtMs } : s));
    }),
    listEvents: vi.fn(async (itemId) =>
      events
        .filter((e) => e.item_id === itemId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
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
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((e) => structuredClone(e));
    }),
    appendEvent: vi.fn(async (evt) => {
      events.push(structuredClone(evt));
    }),
    searchFts: vi.fn(async () => ftsHits.map((h) => ({ ...h }))),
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
    setLocalLock: vi.fn(async () => {}),
    verifyLocalLock: vi.fn(async () => true),
    clearLocalLock: vi.fn(async () => {}),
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

  return client;
}

function makeOfficeTracker(overrides?: Partial<Tracker>): Tracker {
  const base = createTrackerFromPreset('office_sla', 'Document SLA', 'prussian', NOW_ISO);
  return {
    ...base,
    id: 'tracker-doc',
    traits: {
      pipeline: true,
      sla: true,
      physical: true,
      hierarchy: true,
      metrics: true,
    },
    custom_fields: [
      { id: 'cf-applicant', label: 'Applicant', type: 'text' },
      { id: 'cf-desk', label: 'Desk', type: 'single_select', options: ['Front Desk', 'Legal'] },
      { id: 'cf-filed', label: 'Date Filed', type: 'date' },
      { id: 'cf-pages', label: 'Pages', type: 'number' },
      { id: 'cf-old', label: 'Archived Legacy', type: 'text', archived: true },
    ],
    ...overrides,
  };
}

function makeItem(trackerId: string, overrides?: Partial<Item>): Item {
  return {
    id: 'item-1',
    tracker_id: trackerId,
    code: 'D1-044',
    title: 'Barangay Clearance Renewal',
    status_id: 'received',
    priority: null,
    last_context_note: 'Waiting for treasurer signature',
    custom_values: {
      'cf-applicant': 'Juan Dela Cruz',
      'cf-desk': 'Front Desk',
      'cf-filed': '2026-12-27',
      'cf-pages': 4,
    },
    searchable_values_text: 'Juan Dela Cruz Front Desk 2026-12-27 4',
    points: 3,
    sla_tier: '3d',
    sla_started_at: NOW_ISO,
    sla_due_at: DUE_ISO,
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    ...overrides,
  };
}

function StateDriver({
  onReady,
}: {
  onReady: (ctx: ReturnType<typeof useFolio>) => void;
}) {
  const ctx = useFolio();
  if (ctx.ready) {
    onReady(ctx);
  }
  return null;
}

function renderWithStore(
  client: StorageClient,
  ui: React.ReactNode,
  captureCtx?: (ctx: ReturnType<typeof useFolio>) => void
) {
  let latest: ReturnType<typeof useFolio> | null = null;
  const result = render(
    <FolioProvider client={client}>
      <StateDriver
        onReady={(ctx) => {
          latest = ctx;
          captureCtx?.(ctx);
        }}
      />
      {ui}
    </FolioProvider>
  );
  return {
    ...result,
    getCtx: () => {
      if (!latest) throw new Error('Store not ready');
      return latest;
    },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ItemInspector', () => {
  it('renders nothing when no item is selected', async () => {
    const tracker = makeOfficeTracker();
    const client = createMockClient({ trackers: [tracker], items: [makeItem(tracker.id)] });
    const { container } = renderWithStore(client, createElement(ItemInspector));
    await waitFor(() => expect(client.getVaultInfo).toHaveBeenCalled());
    expect(container.querySelector('[data-overlay="inspector"]')).toBeNull();
  });

  it('renders editable title, 1-line Where I Left Off note, custom fields (skipping archived), subtasks, QR card, SLA pause, and formatted custody log', async () => {
    const tracker = makeOfficeTracker();
    const item = makeItem(tracker.id);
    const subtasks: Subtask[] = [
      {
        id: 'sub-1',
        item_id: item.id,
        text: 'Verify ID photocopy',
        done: 0,
        sort_order: 0,
        deleted_at: null,
        updated_at: NOW_ISO,
      },
    ];
    const events: ItemEvent[] = [
      {
        id: 'evt-1',
        item_id: item.id,
        tracker_id: tracker.id,
        event_type: 'created',
        message: 'Created "Barangay Clearance Renewal"',
        actor_name: 'Maria S.',
        payload_json: null,
        created_at: NOW_ISO,
      },
    ];
    const client = createMockClient({ trackers: [tracker], items: [item], subtasks, events });

    const { getCtx } = renderWithStore(client, createElement(ItemInspector));
    await waitFor(() => expect(getCtx().ready).toBe(true));

    await act(async () => {
      getCtx().setSelectedItemId(item.id);
    });

    await waitFor(() => expect(screen.getByDisplayValue('Barangay Clearance Renewal')).toBeTruthy());

    // Edit title and save on Enter
    const titleInput = screen.getByLabelText('Item title') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Updated Clearance Title' } });
    fireEvent.keyDown(titleInput, { key: 'Enter' });
    await waitFor(() => expect(client.updateItem).toHaveBeenCalled());
    const savedTitleArg = (client.updateItem as ReturnType<typeof vi.fn>).mock.calls[0][0] as Item;
    expect(savedTitleArg.title).toBe('Updated Clearance Title');

    // Where I Left Off 1-line note saves on blur / Enter
    const noteInput = screen.getByLabelText('Where I Left Off') as HTMLInputElement;
    expect(noteInput.value).toBe('Waiting for treasurer signature');
    fireEvent.change(noteInput, { target: { value: 'Forwarded to desk 2' } });
    fireEvent.keyDown(noteInput, { key: 'Enter' });
    await waitFor(() => {
      const calls = (client.updateItem as ReturnType<typeof vi.fn>).mock.calls;
      expect(calls.some((c) => (c[0] as Item).last_context_note === 'Forwarded to desk 2')).toBe(true);
    });

    // Custom fields rendered, archived field omitted
    expect(screen.getByLabelText('Applicant')).toBeTruthy();
    expect(screen.getByLabelText('Desk')).toBeTruthy();
    expect(screen.getByLabelText('Date Filed')).toBeTruthy();
    expect(screen.getByLabelText('Pages')).toBeTruthy();
    expect(screen.queryByText('Archived Legacy')).toBeNull();

    // Update custom field recomputes searchable_values_text
    const applicantInput = screen.getByLabelText('Applicant') as HTMLInputElement;
    fireEvent.change(applicantInput, { target: { value: 'Elena Reyes' } });
    fireEvent.blur(applicantInput);
    await waitFor(() => {
      const calls = (client.updateItem as ReturnType<typeof vi.fn>).mock.calls;
      const hit = calls.find((c) => (c[0] as Item).searchable_values_text.includes('Elena Reyes'));
      expect(hit).toBeTruthy();
    });

    // Sub-items checklist rendered + add/toggle/delete
    await waitFor(() => expect(screen.getByText('Verify ID photocopy')).toBeTruthy());
    const addSubInput = screen.getByLabelText('Add sub-item') as HTMLInputElement;
    fireEvent.change(addSubInput, { target: { value: 'Collect stamp fee' } });
    fireEvent.keyDown(addSubInput, { key: 'Enter' });
    await waitFor(() => expect(client.upsertSubtask).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText('Delete sub-item Verify ID photocopy'));
    await waitFor(() => expect(client.softDeleteSubtask).toHaveBeenCalledWith('sub-1', expect.any(Number), expect.any(String)));

    // SLA Pause button present
    expect(screen.getByRole('button', { name: /Pause Clock/i })).toBeTruthy();

    // QR Sticker Card + Print Claim Stub button
    const qrCard = document.querySelector('[data-section="qr-card"]');
    expect(qrCard).toBeTruthy();
    expect(qrCard?.textContent).toContain('D1-044');
    expect(qrCard?.querySelector('svg')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Print Claim Stub/i }));
    await waitFor(() => {
      expect(getCtx().activeModal).toEqual({ type: 'claim_stub_print', itemId: item.id });
    });

    // Chain of Custody formatted as MMM D, YYYY h:mm A + actor_name
    const expectedTs = formatDisplayTimestamp(NOW_ISO, TZ);
    await waitFor(() => expect(screen.getByText(expectedTs)).toBeTruthy());
    expect(screen.getAllByText('Maria S.').length).toBeGreaterThanOrEqual(4);
  });

  it('strictly omits Status, SLA/Pause, Sub-items, and QR Sticker Card when those traits are disabled', async () => {
    const tracker = makeOfficeTracker({
      traits: {
        pipeline: false,
        sla: false,
        physical: false,
        hierarchy: false,
        metrics: false,
      },
    });
    const item = makeItem(tracker.id);
    const client = createMockClient({ trackers: [tracker], items: [item] });

    const { getCtx } = renderWithStore(client, createElement(ItemInspector));
    await waitFor(() => expect(getCtx().ready).toBe(true));

    await act(async () => {
      getCtx().setSelectedItemId(item.id);
    });

    await waitFor(() => expect(screen.getByLabelText('Item title')).toBeTruthy());
    expect(screen.queryByLabelText(tracker.vocabulary.statusLabel)).toBeNull();
    expect(screen.queryByRole('button', { name: /Pause Clock|Resume Clock/i })).toBeNull();
    expect(screen.queryByText(/Sub-items/i)).toBeNull();
    expect(document.querySelector('[data-section="qr-card"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /Print Claim Stub/i })).toBeNull();
  });
});

describe('CommandPalette', () => {
  it('anchors top-third, searches trackers/commands/FTS hits, and navigates via Arrow/Enter', async () => {
    const tracker = makeOfficeTracker();
    const tracker2 = createTrackerFromPreset('software', 'Core App', 'indigo', NOW_ISO);
    const item = makeItem(tracker.id);
    const ftsHits: FtsSearchHit[] = [
      {
        item_id: item.id,
        tracker_id: tracker.id,
        code: 'D1-044',
        title: 'Barangay Clearance Renewal',
      },
    ];
    const client = createMockClient({
      trackers: [tracker, tracker2],
      items: [item],
      ftsHits,
      lockEnabled: true,
    });

    const { getCtx } = renderWithStore(client, createElement(CommandPalette));
    await waitFor(() => expect(getCtx().ready).toBe(true));

    await act(async () => {
      getCtx().setActiveModal({ type: 'command_palette' });
    });

    const overlay = document.querySelector('[data-overlay="top-modal"]');
    expect(overlay).toBeTruthy();

    // Commands include Lock App when enabled
    expect(screen.getByText('Lock App')).toBeTruthy();
    expect(screen.getByText('Document SLA')).toBeTruthy();

    // Type search query to trigger debounced FTS
    const input = screen.getByLabelText('Command search') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Clearance' } });

    await waitFor(() => expect(client.searchFts).toHaveBeenCalledWith('Clearance'), {
      timeout: 1500,
    });
    await waitFor(() => expect(screen.getByText('Barangay Clearance Renewal')).toBeTruthy());

    // ArrowDown moves selection, Enter selects FTS hit
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(getCtx().activeModal).toBeNull();
    });

    // Reopen and press Escape to close
    await act(async () => {
      getCtx().setActiveModal({ type: 'command_palette' });
    });
    const reopenedInput = screen.getByLabelText('Command search');
    fireEvent.keyDown(reopenedInput, { key: 'Escape' });
    await waitFor(() => expect(getCtx().activeModal).toBeNull());
  });
});

describe('ClaimStubPrintModal', () => {
  it('switches paper mode and renders control code, inline SVG QR, received and projected release dates, and calls window.print', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const tracker = makeOfficeTracker();
    const item = makeItem(tracker.id);
    const client = createMockClient({ trackers: [tracker], items: [item] });

    const { getCtx } = renderWithStore(client, createElement(ClaimStubPrintModal));
    await waitFor(() => expect(getCtx().ready).toBe(true));

    await act(async () => {
      getCtx().setActiveModal({ type: 'claim_stub_print', itemId: item.id });
    });

    const stub = document.querySelector('.print-claim-stub');
    expect(stub).toBeTruthy();
    expect(stub?.getAttribute('data-paper')).toBe('58mm');
    expect(stub?.textContent).toContain('D1-044');
    expect(stub?.textContent).toContain('Barangay Clearance Renewal');
    expect(stub?.textContent).toContain(formatDisplayTimestamp(NOW_ISO, TZ));
    expect(stub?.textContent).toContain(formatDisplayTimestamp(DUE_ISO, TZ));
    expect(stub?.querySelector('svg')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '80mm' }));
    expect(document.querySelector('.print-claim-stub')?.getAttribute('data-paper')).toBe('80mm');

    fireEvent.click(screen.getByRole('button', { name: 'Letter' }));
    expect(document.querySelector('.print-claim-stub')?.getAttribute('data-paper')).toBe('letter');

    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });
});

describe('BatchLabelsPrintModal', () => {
  it('renders one grid card per selected item with QR SVG and Control Code and calls window.print', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const tracker = makeOfficeTracker();
    const itemA = makeItem(tracker.id, { id: 'item-a', code: 'D1-001', title: 'Permit Alpha' });
    const itemB = makeItem(tracker.id, { id: 'item-b', code: 'D1-002', title: 'Permit Beta' });
    const client = createMockClient({ trackers: [tracker], items: [itemA, itemB] });

    const { getCtx } = renderWithStore(client, createElement(BatchLabelsPrintModal));
    await waitFor(() => expect(getCtx().ready).toBe(true));

    await act(async () => {
      getCtx().setPrintBatchItemIds([itemA.id, itemB.id]);
      getCtx().setActiveModal({ type: 'batch_labels_print', itemIds: [itemA.id, itemB.id] });
    });

    const cards = document.querySelectorAll('.print-a4-grid .print-label-card');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('D1-001');
    expect(cards[0].textContent).toContain('Permit Alpha');
    expect(cards[0].querySelector('svg')).toBeTruthy();
    expect(cards[1].textContent).toContain('D1-002');
    expect(cards[1].textContent).toContain('Permit Beta');
    expect(cards[1].querySelector('svg')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });
});
