import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from '../../core/presets';
import type { AppSettings, Item, ItemEvent, StorageClient, Tracker, VaultInfo } from '../../core/types';
import { FolioProvider, useFolio } from '../../state/folio-store';
import { NewItemModal } from '../modals/NewItemModal';
import { SettingsModal } from '../modals/SettingsModal';
import { FolioLogo } from '../shared/FolioLogo';
import { FirstRunSetupModal } from './FirstRunSetupModal';
import { LaunchSplash } from './LaunchSplash';
import { LocalLockScreen } from './LocalLockScreen';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { UndoToast } from './UndoToast';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createMockClient(seed?: {
  settings?: Partial<AppSettings>;
  trackers?: Tracker[];
  items?: Item[];
  lockEnabled?: boolean;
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
    listSubtasksForTracker: vi.fn(async () => []),
    upsertSubtask: vi.fn(async () => {}),
    softDeleteSubtask: vi.fn(async () => {}),
    listEvents: vi.fn(async () => []),
    listEventsForTracker: vi.fn(async () => []),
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
    exportXlsxFile: vi.fn(async () => {}),
    readTextFile: vi.fn(async () => ''),
    setLocalLock: vi.fn(async () => {}),
    verifyLocalLock: vi.fn(async () => true),
    clearLocalLock: vi.fn(async () => {}),
    getLockState: vi.fn(async () => ({ enabled: seed?.lockEnabled ?? false, auto_lock_minutes: 15 })),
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

  it('Topbar omits Theme/Density/Calendar/Staff/Report controls and places New item button on the far right', async () => {
    const office = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2026-12-28T09:00:00+08:00');
    const mock = createMockClient({
      trackers: [office],
      settings: { show_operator_switcher: true, active_operator: 'Maria S.', operator_list: ['Maria S.'] },
    });

    render(
      <FolioProvider client={mock.client}>
        <Topbar />
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /New Record/i })).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Toggle color theme/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Toggle row density/i })).toBeNull();
    expect(screen.queryByTitle(/Working calendar/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Maria S\./i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Export HTML report/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Export Excel/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Workspace settings/i })).toBeTruthy();

    const headerButtons = screen.getAllByRole('button');
    const lastBtn = headerButtons[headerButtons.length - 1];
    expect(lastBtn.textContent).toContain('New Record');
  });

  it('UndoToast auto-hides after 5s, pauses on hover, and keeps undoStack intact', async () => {
    vi.useFakeTimers();
    try {
      const office = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2026-12-28T09:00:00+08:00');
      const mock = createMockClient({ trackers: [office] });

      function Harness() {
        const { ready, createItemFromCapture, undoStack } = useFolio();
        if (!ready) return null;
        return (
          <div>
            <button
              type="button"
              onClick={() => void createItemFromCapture(office.id, 'Permit Slip @3d')}
            >
              Add Item
            </button>
            <div data-testid="undo-len">{undoStack.length}</div>
            <UndoToast />
          </div>
        );
      }

      render(
        <FolioProvider client={mock.client}>
          <Harness />
        </FolioProvider>
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Add Item' }));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByRole('status')).toBeTruthy();
      expect(screen.getByTestId('undo-len').textContent).toBe('1');

      // Hover pauses auto-dismiss
      fireEvent.mouseEnter(screen.getByRole('status'));
      await act(async () => {
        vi.advanceTimersByTime(6000);
      });
      expect(screen.getByRole('status')).toBeTruthy();

      // Mouse leave resumes and auto-hides after 5s (+160ms exit animation) without clearing undoStack
      fireEvent.mouseLeave(screen.getByRole('status'));
      await act(async () => {
        vi.advanceTimersByTime(5050);
      });
      // Still mounted briefly in exiting animation state
      expect(screen.getByRole('status').getAttribute('data-exiting')).toBe('true');
      await act(async () => {
        vi.advanceTimersByTime(220);
      });
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByTestId('undo-len').textContent).toBe('1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('SettingsModal General tab persists Font Size selection', async () => {
    const mock = createMockClient({});

    function Harness() {
      const { ready, setActiveModal } = useFolio();
      if (!ready) return null;
      return (
        <div>
          <button type="button" onClick={() => setActiveModal({ type: 'app_settings', tab: 'general' })}>
            Open Settings
          </button>
          <SettingsModal />
        </div>
      );
    }

    render(
      <FolioProvider client={mock.client}>
        <Harness />
      </FolioProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open Settings' }));
    expect(screen.getByText('Font Size')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));

    await waitFor(() => {
      expect(mock.client.setSetting).toHaveBeenCalledWith('font_size', 'lg');
    });
  });

  it('FolioLogo renders only the 4-plane Pure Facet symbol and Settings hosts fixed-height Active Staff & HTML Report', async () => {
    const { container } = render(<FolioLogo size={24} theme="light" />);
    expect(container.querySelectorAll('polygon')).toHaveLength(4);
    expect(container.querySelectorAll('rect')).toHaveLength(0);

    cleanup();
    const office = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', '2026-12-28T09:00:00+08:00');
    const mock = createMockClient({
      trackers: [office],
      settings: {
        show_operator_switcher: true,
        active_operator: 'Maria S.',
        operator_list: ['Maria S.', 'Juan D.'],
      },
    });

    function Harness() {
      const { ready, activeModal, setActiveModal } = useFolio();
      if (!ready) return null;
      return (
        <div>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'app_settings', tab: 'shared_desk' })}
          >
            Open Shared Desk
          </button>
          <div data-testid="active-modal-type">{activeModal?.type ?? 'none'}</div>
          <SettingsModal />
        </div>
      );
    }

    render(
      <FolioProvider client={mock.client}>
        <Harness />
      </FolioProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open Shared Desk' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.style.height).toBe('560px');
    expect(screen.getByText('Active Staff')).toBeTruthy();
    expect(screen.queryByText(/No operators added yet/i)).toBeNull();
    expect(screen.queryByText(/Show active staff switcher in topbar/i)).toBeNull();

    // Select Juan D. as active staff
    fireEvent.click(screen.getByRole('button', { name: 'Set active' }));
    await waitFor(() => {
      expect(mock.client.setSetting).toHaveBeenCalledWith('active_operator', 'Juan D.');
    });

    // Clear active staff
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => {
      expect(mock.client.setSetting).toHaveBeenCalledWith('active_operator', null);
    });

    // Export HTML Report lives in Vault & Backups tab
    fireEvent.click(screen.getByRole('tab', { name: /Vault & Backups/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export HTML Report/i }));
    await waitFor(() => {
      expect(screen.getByTestId('active-modal-type').textContent).toBe('html_report');
    });
  });

  it('LocalLockScreen clears PIN after successful unlock and reopens empty when re-locked', async () => {
    const mock = createMockClient({ settings: { setup_completed: true }, lockEnabled: true });

    function Harness() {
      const { ready, locked, lockApp } = useFolio();
      if (!ready) return null;
      return (
        <div>
          <button type="button" onClick={lockApp}>
            Lock Now
          </button>
          <LocalLockScreen open={locked} />
        </div>
      );
    }

    render(
      <FolioProvider client={mock.client}>
        <Harness />
      </FolioProvider>
    );

    const input1 = (await screen.findByLabelText('PIN or passphrase')) as HTMLInputElement;
    fireEvent.change(input1, { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Folio' }));

    await waitFor(() => {
      expect(mock.client.verifyLocalLock).toHaveBeenCalledWith('1234');
    });

    // Re-lock and confirm input is empty (no retained PIN)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lock Now' }));
    await waitFor(() => {
      const input2 = screen.getByLabelText('PIN or passphrase') as HTMLInputElement;
      expect(input2.value).toBe('');
    });
  });

  it('FirstRunSetupModal resets to step 1 when closed and reopened', async () => {
    const mock = createMockClient({ settings: { setup_completed: true } });

    function Harness({ open }: { open: boolean }) {
      const { ready } = useFolio();
      if (!ready) return null;
      return <FirstRunSetupModal open={open} />;
    }

    const { rerender } = render(
      <FolioProvider client={mock.client}>
        <Harness open={true} />
      </FolioProvider>
    );

    expect(await screen.findByText('What will you use Folio for?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Which tools should be active?')).toBeTruthy();

    rerender(
      <FolioProvider client={mock.client}>
        <Harness open={false} />
      </FolioProvider>
    );
    rerender(
      <FolioProvider client={mock.client}>
        <Harness open={true} />
      </FolioProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('What will you use Folio for?')).toBeTruthy();
    });
  });

  it('LaunchSplash unmounts cleanly after ready becomes true', async () => {
    vi.useFakeTimers();
    let frameCb: FrameRequestCallback | null = null;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frameCb = cb;
      return 1;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    try {
      render(<LaunchSplash ready={true} theme="light" />);
      expect(screen.getByTestId('launch-splash')).toBeTruthy();

      // First frame sets startTs=0, second frame advances past 480ms min duration -> 'hiding'
      await act(async () => {
        frameCb?.(0);
      });
      await act(async () => {
        frameCb?.(600);
      });

      // Advance past 260ms hide transition -> 'gone' (unmounted)
      await act(async () => {
        vi.advanceTimersByTime(320);
      });

      expect(screen.queryByTestId('launch-splash')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
