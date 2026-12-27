export interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  stopPropagation?: boolean;
}

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  ariaLabel,
  stopPropagation = true,
}: CheckboxProps) {
  const filled = checked || indeterminate;

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (stopPropagation) {
          e.stopPropagation();
        }
        onChange(!checked);
      }}
      style={{
        transform: checked ? 'scale(1.05)' : 'scale(1)',
        transition:
          'transform 180ms var(--ease-out-expo), background-color 110ms var(--ease-snappy), border-color 110ms var(--ease-snappy)',
      }}
      className={[
        'w-[16px] h-[16px] rounded-[4.5px] border inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:shadow-[0_0_0_2.5px_var(--accent-ring)] active:scale-[0.94]',
        filled
          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
          : 'bg-[var(--bg-surface)] border-[var(--border-strong)] hover:border-[var(--accent)] text-transparent',
      ].join(' ')}
    >
      <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        {indeterminate && !checked ? (
          <path
            d="M3 7H11"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M2.6 7.3L5.6 10.3L11.4 3.8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={24}
            strokeDashoffset={checked ? 0 : 24}
            style={{
              transition: 'stroke-dashoffset 180ms var(--ease-out-expo)',
            }}
          />
        )}
      </svg>
    </button>
  );
}
