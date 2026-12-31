import { useState, type FormEvent } from 'react';
import { useFolio } from '../../state/folio-store';
import { FolioLogo } from '../shared/FolioLogo';
import { useAnimatedPresence } from '../shared/useAnimatedPresence';

export interface LocalLockScreenProps {
  open?: boolean;
}

export function LocalLockScreen({ open = true }: LocalLockScreenProps) {
  const { unlockApp, settings } = useFolio();
  const { mounted, exiting } = useAnimatedPresence(open, 160);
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

  if (!mounted) return null;

  return (
    <div
      data-overlay="lock-screen"
      data-exiting={exiting ? 'true' : 'false'}
      className={[
        'fixed inset-x-0 bottom-0 top-[36px] z-[var(--z-modal)] bg-[var(--backdrop)] backdrop-blur-[10px] flex items-center justify-center p-4',
        exiting ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in',
      ].join(' ')}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lock-screen-title"
        className={[
          'w-[380px] max-w-[92vw] rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] overflow-hidden',
          exiting ? 'animate-modal-out' : 'animate-modal-in',
        ].join(' ')}
      >
        <div className="p-5 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center justify-center shrink-0">
              <FolioLogo size={26} theme={settings.theme} />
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
