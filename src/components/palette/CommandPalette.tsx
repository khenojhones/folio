import { useEffect, useMemo, useRef, useState } from 'react';
import { getTrackerItemLabels } from '../../core/presets';
import type { FtsSearchHit } from '../../core/types';
import { useFolio } from '../../state/folio-store';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';
import { WorkspaceIcon } from '../shared/WorkspaceIcon';

interface PaletteEntry {
  id: string;
  section: 'Items' | 'Workspaces' | 'Commands';
  label: string;
  meta?: string;
  iconKey?: string;
  onSelect: () => void;
}

export function CommandPalette() {
  const {
    client,
    activeModal,
    setActiveModal,
    trackers,
    activeTracker,
    settings,
    switchRoute,
    setSelectedItemId,
    updateSettings,
    lockApp,
  } = useFolio();

  const isOpen = activeModal?.type === 'command_palette';
  const { mounted, exiting } = useAnimatedPresence(isOpen, 140);
  const [query, setQuery] = useState('');
  const [ftsHits, setFtsHits] = useState<FtsSearchHit[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setFtsHits([]);
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setFtsHits([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void client
        .searchFts(trimmed)
        .then((hits) => {
          if (!cancelled) {
            setFtsHits(hits);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setFtsHits([]);
          }
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query, client]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteEntry[] = [];

    // FTS item hits
    if (q.length > 0) {
      for (const hit of ftsHits) {
        const tracker = trackers.find((t) => t.id === hit.tracker_id);
        list.push({
          id: `fts-${hit.item_id}`,
          section: 'Items',
          label: hit.title,
          meta: hit.code || tracker?.name,
          onSelect: () => {
            switchRoute(hit.tracker_id);
            setSelectedItemId(hit.item_id);
            setActiveModal(null);
          },
        });
      }
    }

    // Workspaces (only show when user has > 1 workspace)
    if (trackers.length > 1) {
      for (const tracker of trackers) {
        if (
          q &&
          !tracker.name.toLowerCase().includes(q) &&
          !tracker.vocabulary.codePrefix.toLowerCase().includes(q)
        ) {
          continue;
        }
        list.push({
          id: `tracker-${tracker.id}`,
          section: 'Workspaces',
          label: tracker.name,
          meta: tracker.vocabulary.codePrefix || undefined,
          iconKey: tracker.icon_key,
          onSelect: () => {
            switchRoute(tracker.id);
            setActiveModal(null);
          },
        });
      }
    }

    const { singular } = getTrackerItemLabels(activeTracker);

    // Quick commands
    const commands: Array<{ id: string; label: string; meta?: string; onSelect: () => void }> = [];
    if (activeTracker) {
      commands.push({
        id: 'cmd-new-item',
        label: `New ${singular}`,
        meta: 'N',
        onSelect: () => setActiveModal({ type: 'new_item', defaultTrackerId: activeTracker.id }),
      });
    }
    commands.push(
      {
        id: 'cmd-briefing',
        label: "Today's Briefing",
        onSelect: () => {
          switchRoute('briefing');
          setActiveModal(null);
        },
      },
      {
        id: 'cmd-new-tracker',
        label: 'New Workspace',
        onSelect: () => setActiveModal({ type: 'new_tracker' }),
      },
      {
        id: 'cmd-calendar',
        label: 'Working Calendar',
        onSelect: () => setActiveModal({ type: 'working_calendar' }),
      },
      {
        id: 'cmd-settings',
        label: 'Settings',
        onSelect: () => setActiveModal({ type: 'app_settings' }),
      },
      {
        id: 'cmd-excel',
        label: 'Export Excel (.xlsx)',
        onSelect: () => setActiveModal({ type: 'excel_export', trackerId: activeTracker?.id }),
      },
      {
        id: 'cmd-report',
        label: 'HTML Report',
        onSelect: () => setActiveModal({ type: 'html_report', trackerId: activeTracker?.id }),
      },
      {
        id: 'cmd-theme',
        label: 'Toggle Theme',
        meta: settings.theme === 'dark' ? 'Switch to Light' : 'Switch to Dark',
        onSelect: () => {
          void updateSettings('theme', settings.theme === 'dark' ? 'light' : 'dark');
          setActiveModal(null);
        },
      }
    );

    if (settings.local_lock.enabled) {
      commands.push({
        id: 'cmd-lock',
        label: 'Lock App',
        onSelect: () => {
          setActiveModal(null);
          lockApp();
        },
      });
    }

    for (const cmd of commands) {
      if (q && !cmd.label.toLowerCase().includes(q)) continue;
      list.push({
        id: cmd.id,
        section: 'Commands',
        label: cmd.label,
        meta: cmd.meta,
        onSelect: cmd.onSelect,
      });
    }

    return list;
  }, [
    query,
    ftsHits,
    trackers,
    activeTracker,
    settings.theme,
    settings.local_lock.enabled,
    switchRoute,
    setSelectedItemId,
    setActiveModal,
    updateSettings,
    lockApp,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [entries.length]);

  if (!mounted) {
    return null;
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setActiveModal(null);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (entries.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % entries.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (entries.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = entries[activeIndex];
      if (target) {
        target.onSelect();
      }
    }
  };

  let lastSection: PaletteEntry['section'] | null = null;

  return (
    <div
      data-overlay="top-modal"
      data-exiting={exiting ? 'true' : 'false'}
      className={[
        'no-print fixed inset-0 z-[var(--z-modal)] bg-[var(--backdrop)] backdrop-blur-[4px] flex justify-center items-start pt-[12vh] px-4',
        exiting ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in',
      ].join(' ')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !exiting) {
          setActiveModal(null);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className={[
          'w-[530px] max-w-[92vw] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] overflow-hidden flex flex-col',
          exiting ? 'animate-palette-out' : 'animate-palette-in',
        ].join(' ')}
      >
        {/* Search Input */}
        <div className="h-[46px] px-3.5 border-b border-[var(--border-subtle)] flex items-center gap-2.5">
          <svg
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            className="text-[var(--ink-tertiary)] shrink-0"
            aria-hidden="true"
          >
            <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            aria-label="Command search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to item, tracker, or command..."
            className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none"
          />
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] border border-[var(--border-default)] text-[var(--ink-tertiary)]">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {entries.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--ink-tertiary)]">
              No matching results.
            </div>
          ) : (
            <ul role="listbox" className="flex flex-col gap-0.5">
              {entries.map((entry, idx) => {
                const showHeader = entry.section !== lastSection;
                lastSection = entry.section;
                const active = idx === activeIndex;
                return (
                  <li key={entry.id}>
                    {showHeader && (
                      <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-[0.06em] uppercase text-[var(--ink-tertiary)]">
                        {entry.section}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => entry.onSelect()}
                      className={[
                        'w-full h-[34px] px-2.5 rounded-[7px] flex items-center justify-between gap-2 text-left transition-colors duration-[110ms]',
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                          : 'text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]',
                      ].join(' ')}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {entry.iconKey && (
                          <WorkspaceIcon iconKey={entry.iconKey} size={13} className="text-[var(--ink-secondary)]" />
                        )}
                        <span className="text-[13px] font-medium truncate">{entry.label}</span>
                      </span>
                      {entry.meta && (
                        <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-tertiary)] shrink-0">
                          {entry.meta}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
