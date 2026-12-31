import { useState, type FormEvent } from 'react';
import { useFolio } from '../../state/folio-store';

export function LocalLockScreen() {
  const { unlockApp } = useFolio();
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!passphrase) return;
    setChecking(true);
    setError(null);
    try {
      const ok = await unlockApp(passphrase);
      if (!ok) {
        setError('Incorrect PIN or passphrase. Please try again.');
        setPassphrase('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify passphrase.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      data-overlay="lock-screen"
      className="animate-backdrop-in fixed inset-x-0 bottom-0 top-[36px] z-[var(--z-modal)] bg-[var(--backdrop)] backdrop-blur-[10px] flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lock-screen-title"
        className="animate-modal-in w-[380px] max-w-[92vw] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] overflow-hidden"
      >
        <div className="p-5 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-[9px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center justify-center text-[var(--ink-primary)] shrink-0">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
                <path d="M5.2 7V5.2A2.8 2.8 0 0 1 10.8 5.2V7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <h2
                id="lock-screen-title"
                className="text-[15px] font-semibold tracking-[-0.022em] text-[var(--ink-primary)]"
              >
                Folio is locked
              </h2>
              <p className="text-[12px] text-[var(--ink-secondary)]">
                Enter your PIN or passphrase to continue.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
            <input
              type="password"
              autoFocus
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="PIN or passphrase"
              aria-label="PIN or passphrase"
              className="h-[36px] px-3 rounded-[7px] bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-ring)]"
            />

            {error && (
              <div className="px-2.5 py-1.5 rounded-[6px] border border-[var(--sla-breach-border)] bg-[var(--sla-breach-bg)] text-[12px] text-[var(--sla-breach-fg)]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={checking || !passphrase}
              className="h-[34px] rounded-[7px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-medium disabled:opacity-50 transition-colors duration-[110ms]"
            >
              {checking ? 'Checking...' : 'Unlock Folio'}
            </button>
          </form>

          <p className="text-[11px] leading-[16px] text-[var(--ink-tertiary)] border-t border-[var(--border-subtle)] pt-3">
            Casual screen lock only — vault files are not disk-encrypted. Use encrypted{' '}
            <span className="font-mono">.folio</span> exports for file-level confidentiality.
          </p>
        </div>
      </div>
    </div>
  );
}
