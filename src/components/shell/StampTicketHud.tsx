import { useEffect, useRef, useState } from 'react';
import { formatDisplayTimestamp } from '../../core/datetime';
import { INKS } from '../../core/presets';
import { useFolio, type StampHudState } from '../../state/folio-store';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

const DURATION_MS = 4000;
const TICK_MS = 40;

export function StampTicketHud() {
  const { stampHud, settings, dismissStampHud, setActiveModal } = useFolio();
  const [remainingMs, setRemainingMs] = useState(DURATION_MS);
  const remainingRef = useRef(DURATION_MS);
  const [paused, setPaused] = useState(false);
  const lastHudRef = useRef<StampHudState | null>(null);
  if (stampHud) lastHudRef.current = stampHud;
  const { mounted, exiting } = useAnimatedPresence(Boolean(stampHud), 160);

  useEffect(() => {
    if (!stampHud) return;
    remainingRef.current = DURATION_MS;
    setRemainingMs(DURATION_MS);
    setPaused(false);
  }, [stampHud?.shownAtMs, stampHud?.itemId]);

  useEffect(() => {
    if (!stampHud || paused) return;
    const id = window.setInterval(() => {
      const next = Math.max(0, remainingRef.current - TICK_MS);
      remainingRef.current = next;
      setRemainingMs(next);
      if (next <= 0) {
        window.clearInterval(id);
        dismissStampHud();
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [stampHud, paused, dismissStampHud]);

  const hud = stampHud ?? lastHudRef.current;
  if (!mounted || !hud) {
    return null;
  }

  const inkDef = INKS.find((i) => i.key === hud.ink) ?? INKS[0];
  const accentHex = settings.theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;
  const pct = Math.max(0, Math.min(1, remainingMs / DURATION_MS));

  return (
    <div
      role="status"
      aria-live="polite"
      data-exiting={exiting ? 'true' : 'false'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={[
        'no-print fixed bottom-[22px] left-1/2 -translate-x-1/2 z-[var(--z-hud)] min-w-[344px] max-w-[92vw] rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-[var(--shadow-lg)] overflow-hidden',
        exiting ? 'animate-toast-out pointer-events-none' : 'animate-toast-in',
      ].join(' ')}
    >
      {/* Upper Ticket Stub */}
      <div className="px-4 pt-3 pb-2.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.055em] uppercase text-[var(--ink-tertiary)]">
            <span className="truncate">{hud.trackerName}</span>
            <span>· Stamped</span>
          </div>
          <div className="text-[13px] font-medium text-[var(--ink-primary)] truncate mt-0.5 max-w-[260px]">
            {hud.title}
          </div>
        </div>
        <button
          type="button"
          onClick={dismissStampHud}
          aria-label="Dismiss stamp ticket"
          className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] shrink-0"
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Perforated Dashed Tear-Line */}
      <div className="relative h-0 border-t border-dashed border-[var(--border-strong)] mx-3">
        <span
          className="absolute -left-[18px] -top-[6px] w-3 h-3 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-default)]"
          aria-hidden="true"
        />
        <span
          className="absolute -right-[18px] -top-[6px] w-3 h-3 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-default)]"
          aria-hidden="true"
        />
      </div>

      {/* Lower Control Code Section */}
      <div className="px-4 py-3 flex items-center justify-between gap-4">
        <div
          className="animate-stamp-settle font-mono text-[38px] leading-[40px] font-bold tracking-[0.04em] tabular-nums"
          style={{ color: accentHex }}
        >
          {hud.code}
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {hud.dueAtIso && (
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--ink-tertiary)]">
                Target Release
              </div>
              <div className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                {formatDisplayTimestamp(hud.dueAtIso, settings.calendar_config.iana_timezone)}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveModal({ type: 'claim_stub_print', itemId: hud.itemId });
              dismissStampHud();
            }}
            className="h-[24px] px-2 rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-[110ms]"
          >
            Print Stub
          </button>
        </div>
      </div>

      {/* Live 4-second Countdown Bar */}
      <div className="h-[2.5px] w-full bg-[var(--bg-subtle)] overflow-hidden">
        <div
          className="h-full origin-left transition-transform duration-[40ms] linear"
          style={{
            backgroundColor: accentHex,
            transform: `scaleX(${pct})`,
          }}
        />
      </div>
    </div>
  );
}
