import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { nowIsoInTz } from './core/datetime';
import { DEFAULT_CALENDAR_CONFIG, INKS } from './core/presets';
import { parseQuickInput } from './core/quick-capture-parser';
import { computeDueAt, normalizeStartToWorkingMinute } from './core/sla-engine';
import type { CalendarConfig, Item, ItemEvent, PauseInterval, ThemeMode, Tracker } from './core/types';
import { createTauriStorageClient } from './services/tauri-storage';
import './styles/fonts.css';
import './styles/tokens.css';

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

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function hideCaptureWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().hide();
  } catch {
    // Window hide failed or unavailable outside desktop shell.
  }
}

function CaptureApp() {
  const client = useMemo(() => createTauriStorageClient(), []);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const [theme, setTheme] = useState<ThemeMode>('light');
  const [calendar, setCalendar] = useState<CalendarConfig>(DEFAULT_CALENDAR_CONFIG);
  const [activeOperator, setActiveOperator] = useState<string | null>(null);
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [selectedTrackerId, setSelectedTrackerId] = useState<string>('');
  const [rawInput, setRawInput] = useState('');
  const [defaultSlaDismissed, setDefaultSlaDismissed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const [rawSettings, list] = await Promise.all([
        client.getAllSettings(),
        client.listTrackers(false),
      ]);
      const sorted = [...list].sort((a, b) =>
        a.sort_order !== b.sort_order
          ? a.sort_order - b.sort_order
          : a.created_at.localeCompare(b.created_at)
      );
      const nextTheme: ThemeMode = rawSettings.theme === 'dark' ? 'dark' : 'light';
      setTheme(nextTheme);
      setActiveOperator(
        typeof rawSettings.active_operator === 'string' ? rawSettings.active_operator : null
      );
      if (rawSettings.calendar_config) {
        setCalendar({
          ...DEFAULT_CALENDAR_CONFIG,
          ...rawSettings.calendar_config,
        });
      }
      setTrackers(sorted);
      setSelectedTrackerId((prev) => {
        if (prev && sorted.some((t) => t.id === prev)) return prev;
        const lastId = rawSettings.last_active_tracker_id;
        if (lastId && sorted.some((t) => t.id === lastId)) return lastId;
        return sorted[0]?.id ?? '';
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load trackers.');
    }
  }, [client]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const activeTracker = useMemo(
    () => trackers.find((t) => t.id === selectedTrackerId) ?? trackers[0] ?? null,
    [trackers, selectedTrackerId]
  );

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-ink', activeTracker?.ink ?? 'prussian');
  }, [theme, activeTracker?.ink]);

  useEffect(() => {
    setDefaultSlaDismissed(false);
  }, [activeTracker?.id]);

  // Listen for window focus/blur so reopening refreshes state and losing focus hides cleanly.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlistenFocus: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        const unlisten = await win.onFocusChanged(({ payload: focused }) => {
          if (focused) {
            setErrorMsg(null);
            void loadContext();
            window.setTimeout(() => inputRef.current?.focus(), 0);
          } else if (!submittingRef.current) {
            setRawInput('');
            setDefaultSlaDismissed(false);
            setErrorMsg(null);
            void hideCaptureWindow();
          }
        });
        if (cancelled) {
          unlisten();
        } else {
          unlistenFocus = unlisten;
        }
      } catch {
        // Ignore outside desktop shell.
      }
    })();

    return () => {
      cancelled = true;
      if (unlistenFocus) unlistenFocus();
    };
  }, [loadContext]);

  const parsed = useMemo(() => {
    if (!activeTracker) return null;
    return parseQuickInput(rawInput, activeTracker.traits, activeTracker.sla_rules);
  }, [rawInput, activeTracker]);

  const handleClose = useCallback(() => {
    setRawInput('');
    setDefaultSlaDismissed(false);
    setErrorMsg(null);
    void hideCaptureWindow();
  }, []);

  const handleSubmit = async () => {
    if (!activeTracker || !parsed || submitting || !parsed.cleanTitle.trim()) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const tz = calendar.iana_timezone;
      const nowDate = new Date();
      const nowIso = nowIsoInTz(tz, nowDate);
      const title = parsed.cleanTitle.trim();

      const initialStatus =
        activeTracker.statuses.find((s) => s.category === 'backlog') ??
        activeTracker.statuses.find((s) => s.category === 'active') ??
        activeTracker.statuses[0];
      const statusId = initialStatus?.id ?? 'active';

      let slaTier: string | null = null;
      let slaStartedAt: string | null = null;
      let slaDueAt: string | null = null;
      let slaPausedAt: string | null = null;
      let slaPauseIntervals: PauseInterval[] = [];

      if (activeTracker.traits.sla) {
        const chosenTierKey = parsed.slaTierIsDefault
          ? defaultSlaDismissed
            ? null
            : parsed.slaTier
          : parsed.slaTier;
        if (chosenTierKey) {
          const tier = activeTracker.sla_rules.tiers.find((t) => t.key === chosenTierKey);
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

      const itemId = generateUuid();
      const draftItem: Item = {
        id: itemId,
        tracker_id: activeTracker.id,
        code: '',
        title,
        status_id: statusId,
        priority: parsed.priority,
        last_context_note: '',
        custom_values: {},
        searchable_values_text: '',
        points: activeTracker.traits.metrics ? parsed.points : null,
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
        tracker_id: activeTracker.id,
        event_type: 'created',
        message: `Created "${title}"`,
        actor_name: activeOperator,
        payload_json: null,
        created_at: nowIso,
      };

      await client.createItem(draftItem, initialEvent);
      await client.setSetting('last_active_tracker_id', activeTracker.id);
      await client.notifyItemsChanged();

      setRawInput('');
      setDefaultSlaDismissed(false);
      await hideCaptureWindow();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  const inkDef = INKS.find((i) => i.key === activeTracker?.ink) ?? INKS[0];
  const pipColor = theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
  const visibleTokens = (parsed?.tokens ?? []).filter((tok) => {
    if (tok.kind === 'sla_tier' && parsed?.slaTierIsDefault && defaultSlaDismissed) {
      return false;
    }
    return true;
  });

  return (
    <div
      data-theme={theme}
      data-ink={activeTracker?.ink ?? 'prussian'}
      className="w-screen h-screen bg-transparent p-1.5 flex items-center justify-center font-sans antialiased select-none"
    >
      <div className="w-full h-full rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] px-3.5 py-2.5 flex flex-col justify-between">
        {/* Top Row: Ink Pip, Tracker Picker, Input, Chips */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: pipColor }}
            aria-hidden="true"
          />

          {trackers.length > 0 && (
            <select
              aria-label="Target tracker"
              value={activeTracker?.id ?? ''}
              onChange={(e) => setSelectedTrackerId(e.target.value)}
              className="h-[26px] max-w-[126px] pr-1 rounded-[5px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11.5px] font-medium text-[var(--ink-secondary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer shrink-0"
            >
              {trackers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}

          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                handleClose();
              } else if (e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={activeTracker?.vocabulary.placeholder ?? 'Capture item...'}
            aria-label="Quick capture input"
            className="flex-1 min-w-0 h-[34px] bg-transparent text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none"
          />
        </div>

        {/* Bottom Row: Parsed Chips & Keyboard Hints */}
        <div className="flex items-center justify-between gap-2 min-h-[24px] pt-1 border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
            {errorMsg ? (
              <span className="text-[11px] text-[var(--sla-breach-fg)] truncate">{errorMsg}</span>
            ) : visibleTokens.length > 0 ? (
              visibleTokens.map((tok) => {
                const isDefaultSla = tok.kind === 'sla_tier' && parsed?.slaTierIsDefault;
                return (
                  <span
                    key={tok.kind}
                    className={[
                      'h-[20px] px-1.5 rounded-[5px] font-mono text-[10.5px] font-medium tabular-nums inline-flex items-center gap-1 shrink-0',
                      isDefaultSla
                        ? 'bg-[var(--bg-hover)] text-[var(--ink-secondary)] border border-[var(--border-default)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent)]',
                    ].join(' ')}
                  >
                    <span>{tok.label}</span>
                    {isDefaultSla && (
                      <button
                        type="button"
                        aria-label="Remove default SLA tier"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setDefaultSlaDismissed(true)}
                        className="hover:text-[var(--ink-primary)] leading-none"
                      >
                        ×
                      </button>
                    )}
                  </span>
                );
              })
            ) : (
              <span className="text-[11px] text-[var(--ink-tertiary)] truncate">
                {activeTracker
                  ? `Adding to ${activeTracker.name}`
                  : 'Open Folio to set up a tracker first'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[10.5px] font-mono text-[var(--ink-tertiary)]">
            <span>Enter to save</span>
            <span aria-hidden="true">·</span>
            <span>Esc to close</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const rootEl = document.getElementById('capture-root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <CaptureApp />
    </StrictMode>
  );
}
