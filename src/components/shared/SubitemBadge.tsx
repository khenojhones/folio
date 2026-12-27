export interface SubitemBadgeProps {
  done: number;
  total: number;
}

const RADIUS = 5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function SubitemBadge({ done, total }: SubitemBadgeProps) {
  if (total <= 0) {
    return null;
  }

  const ratio = Math.min(1, Math.max(0, done / total));
  const dashOffset = CIRCUMFERENCE * (1 - ratio);

  return (
    <span
      data-subitem-badge="true"
      className="inline-flex items-center gap-1 h-[20px] px-1.5 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-mono text-[11px] leading-[16px] font-medium tabular-nums shrink-0"
      title={`${done} of ${total} sub-items completed`}
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 13 13"
        fill="none"
        aria-hidden="true"
        className="shrink-0 -rotate-90"
      >
        <circle
          cx="6.5"
          cy="6.5"
          r={RADIUS}
          stroke="var(--border-strong)"
          strokeWidth="1.6"
        />
        <circle
          cx="6.5"
          cy="6.5"
          r={RADIUS}
          stroke="var(--accent)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke-dashoffset 180ms var(--ease-out-expo)',
          }}
        />
      </svg>
      <span>
        {done}/{total}
      </span>
    </span>
  );
}
