import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { DEFAULT_CALENDAR_CONFIG, createTrackerFromPreset } from '../../core/presets';
import type { SlaSnapshot } from '../../core/sla-engine';
import type {
  AppSettings,
  Item,
  ItemEvent,
  StorageClient,
  Subtask,
  Tracker,
  VaultInfo,
} from '../../core/types';
import { FolioProvider, useFolio } from '../../state/folio-store';
import { Checkbox } from '../shared/Checkbox';
import { SlaPill } from '../shared/SlaPill';
import { StatusPill } from '../shared/StatusPill';
import { SubitemBadge } from '../shared/SubitemBadge';
import { BriefingView } from './BriefingView';
import { BulkActionBar } from './BulkActionBar';
import { FilterStrip } from './FilterStrip';
import { KanbanView } from './KanbanView';
import { TableView } from './TableView';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createMockClient(seed: {
  settings?: Partial<AppSettings>;
  trackers?: Tracker[];
  items?: Item[];
  subtasks?: Subtask[];
  events?: ItemEvent[];
}) {
  const settings: Record<string, unknown> = {
    setup_completed: true,
    active_operator: 'Maria S.',
    calendar_config: {
      ...DEFAULT_CALENDAR_CONFIG,
      iana_timezone: 'Asia/Manila',
      holidays: [],
    },
    ...(seed.settings ?? {}),
  };
  let trackers: Tracker[] = (seed.trackers ?? []).map((t) => structuredClone(t));
  let items: Item[] = (seed.items ?? []).map((i) => structuredClone(i));
  let subtasks: Subtask[] = (seed.subtasks ?? []).map((s) => structuredClone(s));
  const events: ItemEvent[] = (seed.events ?? []).map((e) => structuredClone(e));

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
    listItems: vi.fn(async (trackerId, includeArchived, includeDeleted) =>
      items
        .filter((i) => i.tracker_id === trackerId)
        .filter((i) => includeDeleted || i.deleted_at === null)
        .filter((i) => includeArchived || i.is_archived === 0)
        .map((i) => structuredClone(i))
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
    bulkUpdateItems: vi.fn(async (updatedItems, newEvents) => {
      for (const updated of updatedItems) {
        const idx = items.findIndex((i) => i.id === updated.id);
        if (idx >= 0) items[idx] = structuredClone(updated);
      }
      events.push(...newEvents.map((e: ItemEvent) => structuredClone(e)));
    }),
    softDeleteItems: vi.fn(async (ids, deletedAtMs, nowIso) => {
      const idSet = new Set(ids);
      items = items.map((i) =>
        idSet.has(i.id) ? { ...i, is_archived: 1, deleted_at: deletedAtMs, updated_at: nowIso } : i
      );
    }),
    restoreItems: vi.fn(async () => {}),
    listSubtasks: vi.fn(async (itemId) =>
      subtasks.filter((s) => s.item_id === itemId && s.deleted_at === null).map((s) => structuredClone(s))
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
      if (idx >= 0) subtasks[idx] = structuredClone(subtask);
      else subtasks.push(structuredClone(subtask));
    }),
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
    appendEvent: vi.fn(async (evt) => {
      events.push(structuredClone(evt));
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

  return { client, getItems: () => items, getEvents: () => events };
}

function makeItem(overrides: Partial<Item> & Pick<Item, 'id' | 'tracker_id' | 'title' | 'status_id'>): Item {
  const nowIso = '2026-12-28T10:00:00+08:00';
  return {
    code: '',
    priority: null,
    last_context_note: '',
    custom_values: {},
    searchable_values_text: '',
    points: null,
    sla_tier: null,
    sla_started_at: null,
    sla_due_at: null,
    sla_paused_at: null,
    sla_pause_intervals: [],
    sla_completed_at: null,
    is_archived: 0,
    deleted_at: null,
    created_at: nowIso,
    updated_at: nowIso,
    ...overrides,
  };
}

function RouteInit({
  route,
  checkedIds,
  children,
}: {
  route: 'briefing' | string;
  checkedIds?: string[];
  children: ReactNode;
}) {
  const folio = useFolio();
  return (
    <div>
      <button
        type="button"
        data-testid="init-state"
        onClick={() => {
          folio.switchRoute(route);
          if (checkedIds) folio.setCheckedIds(checkedIds);
        }}
      >
        init
      </button>
      <div data-testid="selected-item">{folio.selectedItemId ?? ''}</div>
      <div data-testid="active-modal">{folio.activeModal?.type ?? ''}</div>
      <div data-testid="batch-ids">{folio.printBatchItemIds.join(',')}</div>
      <div data-testid="item-statuses">
        {folio.items.map((i) => `${i.id}:${i.status_id}`).join('|')}
      </div>
      {folio.ready ? children : null}
    </div>
  );
}

describe('SlaPill', () => {
  it('renders diagonal hatch pattern and data-sla-state="paused" when frozen', () => {
    const paused: SlaSnapshot = {
      state: 'paused',
      label: 'Paused',
      pct: 45,
      remainingWorkMs: 3_600_000,
      dueAtIso: '2026-12-30T15:00:00+08:00',
    };
    const { container } = render(<SlaPill snapshot={paused} />);
    const pill = container.querySelector('[data-sla-state="paused"]') as HTMLElement | null;
    expect(pill).not.toBeNull();
    expect(pill?.style.backgroundImage).toContain('repeating-linear-gradient(-45deg');
    expect(pill?.style.borderStyle).toBe('dashed');
    expect(pill?.textContent).toContain('Paused');
    expect(container.querySelector('[data-sla-runway="true"]')).toBeNull();
  });

  it('renders a 2px bottom runway burn bar when active', () => {
    const active: SlaSnapshot = {
      state: 'warn',
      label: '3h left',
      pct: 82,
      remainingWorkMs: 3 * 3_600_000,
      dueAtIso: '2026-12-28T16:00:00+08:00',
    };
    const { container } = render(<SlaPill snapshot={active} />);
    const pill = container.querySelector('[data-sla-state="warn"]');
    expect(pill).not.toBeNull();
    const runway = container.querySelector('[data-sla-runway="true"]') as HTMLElement | null;
    expect(runway).not.toBeNull();
    expect(runway?.style.height).toBe('2px');
    expect(runway?.style.width).toBe('82%');
  });
});

describe('BriefingView', () => {
  it('renders 4 buckets + collapsible Recently Completed, shows Where I Left Off note on active items, and hides backlog items', async () => {
    const now = new Date();
    const daysAgoIso = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    const hoursAgoIso = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();

    const tracker = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', daysAgoIso(2));
    // Use generous warn pct & 1d/3d/20d so SLA states are deterministic regardless of wall clock day
    tracker.sla_rules = {
      tiers: [
        { key: '1h', label: 'Urgent', workDays: 0.01 },
        { key: '3d', label: 'Simple (3d)', workDays: 3 },
        { key: '20d', label: 'Tech (20d)', workDays: 20 },
      ],
      defaultTier: '3d',
      warningPct: 99,
    };

    const backlogItem = makeItem({
      id: 'i-backlog',
      tracker_id: tracker.id,
      code: 'D1-001',
      title: 'Backlog Intake Paper',
      status_id: 'received',
    });

    const overdueItem = makeItem({
      id: 'i-overdue',
      tracker_id: tracker.id,
      code: 'D1-002',
      title: 'Overdue Zoning Permit',
      status_id: 'review',
      sla_tier: '1h',
      sla_started_at: daysAgoIso(30),
      sla_due_at: daysAgoIso(29),
    });

    const warnItem = makeItem({
      id: 'i-warn',
      tracker_id: tracker.id,
      code: 'D1-003',
      title: 'Expiring Fire Safety Cert',
      status_id: 'review',
      sla_tier: '20d',
      sla_started_at: daysAgoIso(3),
      sla_due_at: daysAgoIso(-10),
    });

    const activeTrackerNoSla = createTrackerFromPreset('software', 'Core App', 'indigo', daysAgoIso(2));
    const activeItem = makeItem({
      id: 'i-active',
      tracker_id: activeTrackerNoSla.id,
      title: 'Refactor auth callback',
      status_id: 'in_progress',
      last_context_note: 'Stopped at token refresh test',
    });

    const pausedItem = makeItem({
      id: 'i-paused',
      tracker_id: tracker.id,
      code: 'D1-004',
      title: 'Waiting on Applicant Deed',
      status_id: 'waiting',
      sla_tier: '3d',
      sla_started_at: daysAgoIso(1),
      sla_paused_at: hoursAgoIso(2),
      sla_pause_intervals: [{ pausedAt: hoursAgoIso(2), resumedAt: null }],
    });

    const doneItem = makeItem({
      id: 'i-done',
      tracker_id: activeTrackerNoSla.id,
      title: 'Ship dark mode tokens',
      status_id: 'done',
      sla_completed_at: hoursAgoIso(3),
      updated_at: hoursAgoIso(3),
    });

    const mock = createMockClient({
      trackers: [tracker, activeTrackerNoSla],
      items: [backlogItem, overdueItem, warnItem, activeItem, pausedItem, doneItem],
    });

    render(
      <FolioProvider client={mock.client}>
        <RouteInit route="briefing">
          <BriefingView />
        </RouteInit>
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByText('Overdue Zoning Permit')).toBeTruthy());

    expect(screen.getByText(/Overdue \/ Breached/i)).toBeTruthy();
    expect(screen.getByText(/Due Today \/ Expiring Soon/i)).toBeTruthy();
    expect(screen.getByText(/In Progress \/ Active/i)).toBeTruthy();
    expect(screen.getByText(/Paused \/ Waiting/i)).toBeTruthy();

    expect(screen.getByText('Expiring Fire Safety Cert')).toBeTruthy();
    expect(screen.getByText('Refactor auth callback')).toBeTruthy();
    expect(screen.getByText('Stopped at token refresh test')).toBeTruthy();
    expect(screen.getByText('Waiting on Applicant Deed')).toBeTruthy();

    // Zero backlog items rendered
    expect(screen.queryByText('Backlog Intake Paper')).toBeNull();

    // Recently Completed is collapsible (collapsed initially)
    expect(screen.queryByText('Ship dark mode tokens')).toBeNull();
    const toggleBtn = screen.getByRole('button', { name: /Recently Completed/i });
    fireEvent.click(toggleBtn);
    expect(screen.getByText('Ship dark mode tokens')).toBeTruthy();

    // Clicking a row selects it for the Inspector
    fireEvent.click(screen.getByText('Refactor auth callback'));
    expect(screen.getByTestId('selected-item').textContent).toBe('i-active');
  });
});

describe('Checkbox & SubitemBadge', () => {
  it('animates SVG stroke-dashoffset on Checkbox and renders progress ring count on SubitemBadge', () => {
    const onChange = vi.fn();
    const { rerender, container } = render(
      <Checkbox checked={false} onChange={onChange} ariaLabel="Toggle row" />
    );
    const pathUnchecked = container.querySelector('path');
    expect(pathUnchecked?.getAttribute('stroke-dashoffset')).toBe('24');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Toggle row' }));
    expect(onChange).toHaveBeenCalledWith(true);

    rerender(<Checkbox checked onChange={onChange} ariaLabel="Toggle row" />);
    const pathChecked = container.querySelector('path');
    expect(pathChecked?.getAttribute('stroke-dashoffset')).toBe('0');

    const { container: badgeContainer } = render(<SubitemBadge done={2} total={3} />);
    expect(badgeContainer.textContent).toContain('2/3');
    expect(badgeContainer.querySelector('svg')).not.toBeNull();
  });
});

describe('TableView', () => {
  function mockScrollViewport() {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1024);
  }

  it('omits Status, SLA, Code, Sub-items, and Points columns when disabled (Trait-Adaptive DOM absence)', async () => {
    mockScrollViewport();

    const nowIso = '2026-12-28T10:00:00+08:00';
    const logbook = createTrackerFromPreset('logbook', 'Mail Log', 'pine', nowIso);
    logbook.traits = {
      pipeline: false,
      sla: false,
      physical: false,
      hierarchy: false,
      metrics: false,
    };

    const item = makeItem({
      id: 'm-1',
      tracker_id: logbook.id,
      code: 'ML-001',
      title: 'Received courier parcel',
      status_id: logbook.statuses[0].id,
      points: 5,
    });

    const mock = createMockClient({
      trackers: [logbook],
      items: [item],
    });

    render(
      <FolioProvider client={mock.client}>
        <RouteInit route={logbook.id}>
          <FilterStrip />
          <TableView />
        </RouteInit>
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByTestId('init-state')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByTestId('init-state'));
    });

    await waitFor(() => expect(screen.getByText('Received courier parcel')).toBeTruthy());

    // Disabled traits must be absent from the DOM
    expect(screen.queryByText(logbook.vocabulary.statusLabel)).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /SLA/i })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /Code/i })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /Points/i })).toBeNull();
    expect(screen.queryByTestId('metrics-rollup')).toBeNull();
    expect(screen.queryByText('ML-001')).toBeNull();
    expect(screen.queryByText(/pts/i)).toBeNull();
  });

  it('supports J/K/Enter keyboard navigation and inline StatusPill popover updates', async () => {
    mockScrollViewport();

    const nowIso = '2026-12-28T10:00:00+08:00';
    const tracker = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', nowIso);
    const itemA = makeItem({
      id: 't-1',
      tracker_id: tracker.id,
      code: 'D1-001',
      title: 'Permit Alpha',
      status_id: 'received',
    });
    const itemB = makeItem({
      id: 't-2',
      tracker_id: tracker.id,
      code: 'D1-002',
      title: 'Permit Beta',
      status_id: 'review',
    });

    const mock = createMockClient({ trackers: [tracker], items: [itemA, itemB] });

    render(
      <FolioProvider client={mock.client}>
        <RouteInit route={tracker.id}>
          <TableView />
        </RouteInit>
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByTestId('init-state')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByTestId('init-state'));
    });
    await waitFor(() => expect(screen.getByText('Permit Alpha')).toBeTruthy());

    // Keyboard J focuses first row, J again moves to second, Enter selects it
    fireEvent.keyDown(window, { key: 'j' });
    expect(document.querySelector('[data-item-id="t-1"]')?.getAttribute('data-focused')).toBe('true');
    fireEvent.keyDown(window, { key: 'j' });
    expect(document.querySelector('[data-item-id="t-2"]')?.getAttribute('data-focused')).toBe('true');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByTestId('selected-item').textContent).toBe('t-2');

    // Inline status popover portals to document.body and changes Permit Alpha from Received -> In Review
    const rowA = document.querySelector('[data-item-id="t-1"]') as HTMLElement;
    fireEvent.click(within(rowA).getByRole('button', { name: 'Received' }));
    const listbox = screen.getByRole('listbox', { name: 'Select status' });
    expect(listbox.parentElement).toBe(document.body);
    await act(async () => {
      fireEvent.click(within(listbox).getByRole('option', { name: 'In Review' }));
    });
    await waitFor(() => {
      expect(screen.getByTestId('item-statuses').textContent).toContain('t-1:review');
    });
  });
});

describe('BulkActionBar', () => {
  it('shows when checkedIds.size > 0, omits Advance Stage when pipeline OFF, and omits Print QR Labels (A4) when physical OFF', async () => {
    const nowIso = '2026-12-28T10:00:00+08:00';
    const tracker = createTrackerFromPreset('personal', 'Simple Notes', 'pine', nowIso);
    tracker.traits = {
      pipeline: false,
      sla: false,
      physical: false,
      hierarchy: false,
      metrics: false,
    };
    const item = makeItem({
      id: 'p-1',
      tracker_id: tracker.id,
      title: 'Buy paper clips',
      status_id: tracker.statuses[0].id,
    });

    const mock = createMockClient({ trackers: [tracker], items: [item] });

    const { rerender } = render(
      <FolioProvider client={mock.client}>
        <RouteInit route={tracker.id} checkedIds={[]}>
          <BulkActionBar />
        </RouteInit>
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByTestId('init-state')).toBeTruthy());
    expect(screen.queryByText(/selected/i)).toBeNull();

    // Select item on tracker with pipeline OFF & physical OFF
    rerender(
      <FolioProvider client={mock.client}>
        <RouteInit route={tracker.id} checkedIds={['p-1']}>
          <BulkActionBar />
        </RouteInit>
      </FolioProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('init-state'));
    });

    expect(screen.getByText(/1 selected/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Advance Stage/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Print QR Labels \(A4\)/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Archive \/ Delete/i })).toBeTruthy();

    // Now test with office_sla tracker (pipeline ON & physical ON)
    cleanup();
    const office = createTrackerFromPreset('office_sla', 'Permits', 'terracotta', nowIso);
    const officeItem = makeItem({
      id: 'o-1',
      tracker_id: office.id,
      code: 'D1-001',
      title: 'Permit file',
      status_id: 'received',
    });
    const officeMock = createMockClient({ trackers: [office], items: [officeItem] });

    render(
      <FolioProvider client={officeMock.client}>
        <RouteInit route={office.id} checkedIds={['o-1']}>
          <BulkActionBar />
        </RouteInit>
      </FolioProvider>
    );
    await waitFor(() => expect(screen.getByTestId('init-state')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByTestId('init-state'));
    });

    expect(screen.getByRole('button', { name: /Advance Stage/i })).toBeTruthy();
    const printBtn = screen.getByRole('button', { name: /Print QR Labels \(A4\)/i });
    fireEvent.click(printBtn);
    expect(screen.getByTestId('active-modal').textContent).toBe('batch_labels_print');
    expect(screen.getByTestId('batch-ids').textContent).toBe('o-1');
  });
});

describe('KanbanView', () => {
  it('updates item status on drop into target status column', async () => {
    const nowIso = '2026-12-28T10:00:00+08:00';
    const tracker = createTrackerFromPreset('software', 'Core App', 'indigo', nowIso);
    const item = makeItem({
      id: 'k-1',
      tracker_id: tracker.id,
      title: 'Implement cache eviction',
      status_id: 'backlog',
      points: 3,
      last_context_note: 'Check LRU edge case',
    });

    const mock = createMockClient({ trackers: [tracker], items: [item] });

    render(
      <FolioProvider client={mock.client}>
        <RouteInit route={tracker.id}>
          <KanbanView />
        </RouteInit>
      </FolioProvider>
    );

    await waitFor(() => expect(screen.getByTestId('init-state')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByTestId('init-state'));
    });

    await waitFor(() => expect(screen.getByText('Implement cache eviction')).toBeTruthy());

    const card = screen.getByText('Implement cache eviction').closest('[draggable="true"]')!;
    const targetCol = screen.getByTestId('kanban-col-in_progress');

    const dataTransfer = {
      data: {} as Record<string, string>,
      setData(type: string, val: string) {
        this.data[type] = val;
      },
      getData(type: string) {
        return this.data[type] ?? '';
      },
      effectAllowed: 'move',
      dropEffect: 'move',
    };

    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(targetCol, { dataTransfer });
    await act(async () => {
      fireEvent.drop(targetCol, { dataTransfer });
    });

    await waitFor(() => {
      expect(screen.getByTestId('item-statuses').textContent).toContain('k-1:in_progress');
    });
    expect(within(targetCol).getByText('Implement cache eviction')).toBeTruthy();
  });

  it('StatusPill flips upward with clamped maxHeight and right-anchors when align="right"', () => {
    const origInnerHeight = window.innerHeight;
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 300 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });

    const statuses = Array.from({ length: 8 }, (_, i) => ({
      id: `s${i}`,
      label: `Very Long Document Processing Stage ${i + 1}`,
      color: '#244cc8',
      category: 'active' as const,
    }));

    const { container } = render(
      <StatusPill
        status={statuses[0]}
        statuses={statuses}
        align="right"
        onSelect={() => {}}
      />
    );
    const trigger = container.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement;
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 680,
      y: 220,
      top: 220,
      bottom: 244,
      left: 680,
      right: 784,
      width: 104,
      height: 24,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.click(trigger);
    const listbox = screen.getByRole('listbox', { name: 'Select status' });
    // spaceBelow = 300 - 244 - 5 - 8 = 43, spaceAbove = 220 - 5 - 8 = 207 (< estHeight 260, but > spaceBelow)
    expect(listbox.style.bottom).toBe('85px');
    expect(listbox.style.maxHeight).toBe('207px');
    expect(listbox.style.right).toBe('16px');
    expect(listbox.style.left).toBe('');
    expect(listbox.className).toContain('max-w-[260px]');

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerHeight });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
  });
});
