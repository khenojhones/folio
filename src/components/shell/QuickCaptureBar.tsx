import { useEffect, useMemo, useState, type RefObject } from 'react';
import { INKS } from '../../core/presets';
import { parseQuickInput } from '../../core/quick-capture-parser';
import { useFolio } from '../../state/folio-store';

export interface QuickCaptureBarProps {
  inputRef?: RefObject<HTMLInputElement | null>;
}

const POINT_PILLS = [1, 3, 5];

export function QuickCaptureBar({ inputRef }: QuickCaptureBarProps) {
  const { activeTracker, trackers, settings, createItemFromCapture } = useFolio();
  const [rawInput, setRawInput] = useState('');
  const [focused, setFocused] = useState(false);
  const [overrideTrackerId, setOverrideTrackerId] = useState<string | null>(null);
  const [defaultSlaDismissed, setDefaultSlaDismissed] = useState(false);
  const [pillSlaTier, setPillSlaTier] = useState<string | null>(null);
  const [pillPoints, setPillPoints] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const targetTracker = useMemo(() => {
    if (activeTracker) return activeTracker;
    if (overrideTrackerId) {
      const found = trackers.find((t) => t.id === overrideTrackerId);
      if (found) return found;
    }
    const lastId = settings.last_active_tracker_id;
    if (lastId) {
      const found = trackers.find((t) => t.id === lastId);
      if (found) return found;
    }
    return trackers[0] ?? null;
  }, [activeTracker, overrideTrackerId, settings.last_active_tracker_id, trackers]);

  useEffect(() => {
    setDefaultSlaDismissed(false);
    setPillSlaTier(null);
    setPillPoints(null);
  }, [targetTracker?.id]);

  const parsed = useMemo(() => {
    if (!targetTracker) return null;
    return parseQuickInput(rawInput, targetTracker.traits, targetTracker.sla_rules);
  }, [rawInput, targetTracker]);

  if (!targetTracker || !parsed) {
    return null;
  }

  const inkDef = INKS.find((i) => i.key === targetTracker.ink) ?? INKS[0];
  const pipColor = settings.theme === 'dark' ? inkDef.darkHex : inkDef.lightHex;

  const visibleTokens = parsed.tokens.filter((tok) => {
    if (tok.kind === 'sla_tier' && parsed.slaTierIsDefault && defaultSlaDismissed && !pillSlaTier) {
      return false;
    }
    return true;
  });

  const handleSubmit = async () => {
    if (submitting || !parsed.cleanTitle.trim()) return;
    setSubmitting(true);
    try {
      const effectiveSlaTier = targetTracker.traits.sla
        ? parsed.slaTierIsDefault
          ? pillSlaTier ?? (defaultSlaDismissed ? null : parsed.slaTier)
          : parsed.slaTier
        : null;
      const effectivePoints = targetTracker.traits.metrics
        ? parsed.points ?? pillPoints
        : null;

      await createItemFromCapture(targetTracker.id, rawInput, {}, {
        overrideSlaTier: effectiveSlaTier,
        overridePoints: effectivePoints,
      });

      setRawInput('');
      setDefaultSlaDismissed(false);
      setPillSlaTier(null);
      setPillPoints(null);
    } finally {
      setSubmitting(false);
    }
  };

  const showHelpers = focused || rawInput.length > 0;
  const hasSlaHelpers = targetTracker.traits.sla && targetTracker.sla_rules.tiers.length > 0;
  const hasMetricHelpers = targetTracker.traits.metrics;

  return (
    <div className="no-print px-[14px] py-[9px] border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div
        className={[
          'min-h-[36px] px-2.5 rounded-[8px] border bg-[var(--bg-subtle)] flex items-center gap-2 transition-all duration-[110ms]',
          focused
            ? 'border-[var(--accent)] bg-[var(--bg-surface)] shadow-[0_0_0_3px_var(--accent-ring)]'
            : 'border-[var(--border-default)] hover:border-[var(--border-strong)]',
        ].join(' ')}
      >
        <span
          className="text-[var(--accent)] font-mono text-[14px] font-semibold leading-none shrink-0"
          aria-hidden="true"
        >
          +
        </span>

        {!activeTracker && trackers.length > 1 && (
          <div className="flex items-center gap-1 pr-1.5 border-r border-[var(--border-default)] shrink-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: pipColor }}
              aria-hidden="true"
            />
            <select
              aria-label="Target tracker"
              value={targetTracker.id}
              onChange={(e) => setOverrideTrackerId(e.target.value)}
              className="bg-transparent text-[11.5px] font-medium text-[var(--ink-secondary)] focus:outline-none cursor-pointer max-w-[120px]"
            >
              {trackers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <input
          ref={inputRef}
          type="text"
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder={targetTracker.vocabulary.placeholder}
          aria-label="Quick capture"
          className="flex-1 min-w-0 h-[34px] bg-transparent text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none"
        />

        {/* Inline Parsed Token Chips */}
        <div className="flex items-center gap-1 shrink-0">
          {pillSlaTier && parsed.slaTierIsDefault && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setPillSlaTier(null)}
              className="h-[22px] px-1.5 rounded-[5px] bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10.5px] font-medium tabular-nums flex items-center gap-1"
            >
              <span>@{pillSlaTier}</span>
              <span aria-hidden="true">×</span>
            </button>
          )}

          {visibleTokens.map((tok) => {
            if (tok.kind === 'sla_tier' && pillSlaTier && parsed.slaTierIsDefault) {
              return null;
            }
            const isDefaultSla = tok.kind === 'sla_tier' && parsed.slaTierIsDefault;
            return (
              <span
                key={tok.kind}
                className={[
                  'h-[22px] px-1.5 rounded-[5px] font-mono text-[10.5px] font-medium tabular-nums flex items-center gap-1',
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
          })}

          {pillPoints !== null && parsed.points === null && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setPillPoints(null)}
              className="h-[22px] px-1.5 rounded-[5px] bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10.5px] font-medium tabular-nums flex items-center gap-1"
            >
              <span>@{pillPoints}pts</span>
              <span aria-hidden="true">×</span>
            </button>
          )}

          <button
            type="button"
            disabled={submitting || !parsed.cleanTitle.trim()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void handleSubmit()}
            className="h-[24px] px-2 rounded-[5px] text-[11px] font-medium bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-default transition-all duration-[110ms] active:scale-[0.97]"
          >
            Add
          </button>
        </div>
      </div>

      {/* Quiet 1-click Optional Helper Pills */}
      {showHelpers && (hasSlaHelpers || hasMetricHelpers) && (
        <div className="flex items-center gap-1.5 mt-2 flex-wrap">
          {hasSlaHelpers && (
            <div className="flex items-center gap-1">
              <span className="text-[10.5px] text-[var(--ink-tertiary)] mr-0.5">SLA:</span>
              {targetTracker.sla_rules.tiers.map((tier) => {
                const active =
                  (!parsed.slaTierIsDefault && parsed.slaTier === tier.key) ||
                  (parsed.slaTierIsDefault && pillSlaTier === tier.key) ||
                  (parsed.slaTierIsDefault &&
                    !pillSlaTier &&
                    !defaultSlaDismissed &&
                    parsed.slaTier === tier.key);
                return (
                  <button
                    key={tier.key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setDefaultSlaDismissed(false);
                      setPillSlaTier((prev) => (prev === tier.key ? null : tier.key));
                    }}
                    className={[
                      'h-[22px] px-2 rounded-[5px] font-mono text-[10.5px] font-medium tabular-nums border transition-colors duration-[110ms]',
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                    ].join(' ')}
                  >
                    {tier.key}
                  </button>
                );
              })}
            </div>
          )}

          {hasMetricHelpers && (
            <div className="flex items-center gap-1 ml-1">
              <span className="text-[10.5px] text-[var(--ink-tertiary)] mr-0.5">Effort:</span>
              {POINT_PILLS.map((pts) => {
                const active = parsed.points === pts || (parsed.points === null && pillPoints === pts);
                return (
                  <button
                    key={pts}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setPillPoints((prev) => (prev === pts ? null : pts))}
                    className={[
                      'h-[22px] px-2 rounded-[5px] font-mono text-[10.5px] font-medium tabular-nums border transition-colors duration-[110ms]',
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]',
                    ].join(' ')}
                  >
                    {pts} pts
                  </button>
                );
              })}
            </div>
          )}

          <span className="ml-auto text-[10.5px] text-[var(--ink-tertiary)] font-mono">
            Enter to save
          </span>
        </div>
      )}
    </div>
  );
}
