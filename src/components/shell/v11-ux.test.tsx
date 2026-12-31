import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from '../../core/presets';
import type { AppSettings, Item, ItemEvent, StorageClient, Tracker, VaultInfo } from '../../core/types';
import { FolioProvider, useFolio } from '../../state/folio-store';
import { NewItemModal } from '../modals/NewItemModal';
import { FirstRunSetupModal } from './FirstRunSetupModal';
import { Sidebar } from './Sidebar';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createMockClient(seed?: {
  settings?: Partial<AppSettings>;
  trackers?: Tracker[];
  items?: Item[];
}) {
  const settings: Record<string, unknown> = {
    setup_completed: true,
    active_operator: 'Maria S.',
    calendar_config: { ...DEFAULT_CALENDAR_CONFIG, iana_timezone: 'Asia/Manila' },
    ...(seed?.settings ?? {}),
  };
  let trackers: Tracker[] = (seed?.trackers ?? []).map((t) => structuredClone(t));
  let items: Item[] = (seed?.items ?? []).map((i) => structuredClone(i));
  const events: ItemEvent[] = [];

  const vaultInfo: VaultInfo = {
    vault_path: 'C:\\Users\\Test\\Documents\\Folio_Vault',
    db_path: 'C:\\Users\\Test\\Documents\\Folio_Vault\\core.sqlite',
    is_portable: false,
    exists: true,
  };

  const client: StorageClient = {
    getVaultInfo: vi.fn(async () => ({ ...vaultInfo })),
    openVaultFolder: vi.fn(async () => {}),
    changeVaultFolder: vi.fn(async (p) => ({ ...vaultInfo, vault_path: p })),
    checkVaultExists: vi.fn(async () => false),
    getAllSettings: vi.fn(async () => structuredClone(settings) as Partial<AppSettings>),
    setSetting: vi.fn(async (k, v) => {
      settings[k] = structuredClone(v);
    }),
    listTrackers: vi.fn(async () => trackers.map((t) => structuredClone(t))),
    upsertTracker: vi.fn(async (t) => {
      const i = trackers.findIndex((x) => x.id === t.id);
      if (i >= 0) trackers[i] = structuredClone(t);
      else trackers.push(structuredClone(t));
    }),
    softDeleteTracker: vi.fn(async () => {}),
    restoreTracker: vi.fn(async () => {}),
    listItems: vi.fn(async () => items.map((i) => structuredClone(i))),
    listAllActiveItems: vi.fn(async () => items.map((i) => structuredClone(i))),
    createItem: vi.fn(async (item, evt) => {
      const next = { ...structuredClone(item), code: 'D1-001' };
      items.push(next);
      events.push(structuredClone(evt));
      return structuredClone(next);
    }),
    updateItem: vi.fn(async () => {}),
    bulkUpdateItems: vi.fn(async () => {}),
    softDeleteItems: vi.fn(async () => {}),
    restoreItems: vi.fn(async () => {}),
    listSubtasks: vi.fn(async () => []),
    upsertSubtask: vi.fn(async () => {}),
    softDeleteSubtask: vi.fn(async () => {}),
    listEvents: vi.fn(async () => []),
    appendEvent: vi.fn(async () => {}),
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
    readTextFile: vi.fn(async () => ''),
    setLocalLock: vi.fn(async () => {}),
    verifyLocalLock: vi.fn(async () => true),
    clearLocalLock: vi.fn(async () => {}),
    getLockState: vi.fn(async () => ({ enabled: false, auto_lock_minutes: 15 })),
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

  return { client, getItems: () => items, getTrackers: () => trackers };
}

describe('v1.1.0 UX flows', () => {
  it('Sidebar hides workspace switcher for single workspace and derives pages from traits', async () => {
    const office = createTrackerFromPreset('office_sla', 'Permits Desk', 'terracotta', '2026-12-28T09:00:00+08:00');
    const mock = createMockClient({ trackers: [office] });

    render(
      <FolioProvider client={mock.client}>
        <Sidebar />
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByRole('navigation', { name: 'Workspace pages' })).toBeTruthy());
    const nav = within(screen.getByRole('navigation', { name: 'Workspace pages' }));
    expect(nav.getByText("Today's Briefing")).toBeTruthy();
    expect(nav.getByText('All Records')).toBeTruthy();
    expect(nav.getByText('Board')).toBeTruthy();
    expect(nav.getByText('Deadlines')).toBeTruthy();
    expect(nav.getByText('Codes & Print')).toBeTruthy();
    expect(nav.getByText('Completed')).toBeTruthy();

    // No multi-tracker list or switcher in single-workspace mode
    expect(screen.queryByRole('button', { name: /Switch workspace/i })).toBeNull();
    expect(screen.queryByText(/New tracker/i)).toBeNull();

    // Adding a second workspace reveals the switcher
    cleanup();
    const dev = createTrackerFromPreset('software', 'Core App', 'indigo', '2026-12-28T09:05:00+08:00');
    const multiMock = createMockClient({ trackers: [office, dev] });
    render(
      <FolioProvider client={multiMock.client}>
        <Sidebar />
      </FolioProvider>
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /Switch workspace/i })).toBeTruthy());
  });

  it('NewItemModal creates items with inline tokens, context note, and Create another mode', async () => {
    const dev = createTrackerFromPreset('software', 'Core API', 'indigo', '2026-12-28T09:00:00+08:00');
    const mock = createMockClient({ trackers: [dev] });

    function Harness() {
      const { ready, setActiveModal, activeModal } = useFolio();
      if (!ready) return null;
      return (
        <div>
          <button type="button" onClick={() => setActiveModal({ type: 'new_item', defaultTrackerId: dev.id })}>
            Open New
          </button>
          <div data-testid="modal-open">{activeModal?.type ?? 'closed'}</div>
          <NewItemModal />
        </div>
      );
    }

    render(
      <FolioProvider client={mock.client}>
        <Harness />
      </FolioProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open New' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    // SLA is OFF for software preset -> Deadline section must be omitted
    expect(screen.queryByText(/Deadline \(SLA\)/i)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Task title/i), {
      target: { value: 'Fix token expiry @5pts @high' },
    });
    expect(screen.getByText('@5pts')).toBeTruthy();
    expect(screen.getByText('@high')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Where I left off/i), {
      target: { value: 'Checked refresh handler' },
    });
    fireEvent.click(screen.getByLabelText(/Create another/i));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create Task' }));
    });

    await waitFor(() => expect(mock.client.createItem).toHaveBeenCalledTimes(1));
    const created = mock.getItems()[0];
    expect(created.title).toBe('Fix token expiry');
    expect(created.points).toBe(5);
    expect(created.priority).toBe('high');
    expect(created.last_context_note).toBe('Checked refresh handler');
    // Stays open because Create another is checked
    expect(screen.getByTestId('modal-open').textContent).toBe('new_item');
  });

  it('FirstRunSetupModal walks through 1-by-1 questions and skips working-hours step when SLA is off', async () => {
    const mock = createMockClient({ settings: { setup_completed: false }, trackers: [] });
    render(
      <FolioProvider client={mock.client}>
        <FirstRunSetupModal />
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByText('What will you use Folio for?')).toBeTruthy());
    // Default office_sla has SLA ON -> 5 steps
    expect(screen.getByText('Step 1 of 5')).toBeTruthy();

    // Selecting Software (SLA OFF) drops step count to 4
    fireEvent.click(screen.getByRole('button', { name: /Software & Dev Work/i }));
    expect(screen.getByText('Step 1 of 4')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Workspace Name/i), {
      target: { value: 'My Dev Desk' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Which tools should be active?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Make it yours')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Your records stay on this device')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open My Workspace' }));
    });

    await waitFor(() => expect(mock.getTrackers()).toHaveLength(1));
    expect(mock.getTrackers()[0].name).toBe('My Dev Desk');
    expect(mock.client.setSetting).toHaveBeenCalledWith('setup_completed', true);
  });
});
