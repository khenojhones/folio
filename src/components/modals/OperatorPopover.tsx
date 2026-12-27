import { useState } from 'react';
import { useFolio } from '../../state/folio-store';

export interface OperatorPopoverProps {
  onClose: () => void;
  onManageOperators?: () => void;
  className?: string;
}

export function OperatorPopover({
  onClose,
  onManageOperators,
  className = '',
}: OperatorPopoverProps) {
  const { settings, setActiveOperator, updateSettings } = useFolio();
  const [newName, setNewName] = useState('');

  const handleSelect = async (name: string) => {
    await setActiveOperator(name);
    onClose();
  };

  const handleAdd = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    await setActiveOperator(trimmed);
    setNewName('');
    onClose();
  };

  const handleRemove = async (name: string) => {
    const nextList = settings.operator_list.filter((op) => op !== name);
    await updateSettings('operator_list', nextList);
    if (settings.active_operator === name) {
      await updateSettings('active_operator', nextList[0] ?? null);
    }
  };

  return (
    <div
      data-overlay="popover"
      className={[
        'z-[var(--z-popover)] min-w-[206px] rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] p-1.5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.055em] text-[var(--ink-tertiary)]">
        Active Operator
      </div>

      <div className="flex flex-col gap-0.5 max-h-[180px] overflow-y-auto">
        {settings.operator_list.map((op) => {
          const active = settings.active_operator === op;
          return (
            <div
              key={op}
              className="flex items-center gap-1 group"
            >
              <button
                type="button"
                onClick={() => void handleSelect(op)}
                className={[
                  'flex-1 min-w-0 px-2 py-1.5 rounded-[6px] text-left text-[12.5px] flex items-center justify-between gap-2 transition-colors duration-[110ms]',
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]',
                ].join(' ')}
              >
                <span className="truncate">{op}</span>
                {active && (
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M3.5 8.5L6.5 11.5L12.5 5"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
              <button
                type="button"
                aria-label={`Remove ${op}`}
                onClick={() => void handleRemove(op)}
                className="w-6 h-6 shrink-0 rounded-[5px] flex items-center justify-center text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--sla-breach-fg)]"
              >
                ×
              </button>
            </div>
          );
        })}
        {settings.operator_list.length === 0 && (
          <div className="px-2 py-1.5 text-[12px] text-[var(--ink-tertiary)]">
            No operators saved yet.
          </div>
        )}
      </div>

      <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex gap-1">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAdd();
            }
          }}
          placeholder="Add name..."
          className="flex-1 min-w-0 h-[28px] px-2 rounded-[6px] text-[12px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={() => void handleAdd()}
          className="h-[28px] px-2 rounded-[6px] text-[11.5px] font-medium bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors duration-[110ms]"
        >
          Add
        </button>
      </div>

      {onManageOperators && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onManageOperators();
          }}
          className="mt-1 w-full px-2 py-1 rounded-[5px] text-left text-[11.5px] text-[var(--ink-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)]"
        >
          Manage operators...
        </button>
      )}
    </div>
  );
}
