const HINTS: Array<{ keys: string; label: string }> = [
  { keys: 'J/K', label: 'Move' },
  { keys: '↵', label: 'Open' },
  { keys: 'X', label: 'Select' },
  { keys: 'N', label: 'Capture' },
  { keys: '/', label: 'Filter' },
  { keys: 'Ctrl+K', label: 'Jump' },
  { keys: 'Ctrl+Z', label: 'Undo' },
];

export function StatusFooter() {
  return (
    <footer className="no-print h-[26px] shrink-0 px-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3 overflow-x-auto">
      <div className="flex items-center gap-3 shrink-0">
        {HINTS.map((hint) => (
          <span key={hint.keys} className="flex items-center gap-1 text-[10.5px] text-[var(--ink-tertiary)]">
            <kbd className="font-mono text-[10px] leading-[13px] font-medium px-1 rounded-[3px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]">
              {hint.keys}
            </kbd>
            <span>{hint.label}</span>
          </span>
        ))}
      </div>
      <span className="text-[10.5px] text-[var(--ink-tertiary)] shrink-0 max-[680px]:hidden">
        Saved on this device
      </span>
    </footer>
  );
}
