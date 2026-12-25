import { useState, type SyntheticEvent } from 'react';
import { Button } from '../../ui/Button';
import { useSettings } from '../settings/settingsStore';
import { useSync } from './syncStore';

/** Settings card: sign in with e-mail and password, then sync runs by itself. */
export function SyncSection() {
  const t = useSettings((s) => s.t);
  const language = useSettings((s) => s.settings.language);
  const { status, email, lastSyncAt } = useSync();
  const [draftEmail, setDraftEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: SyntheticEvent) => {
    e.preventDefault();
    void run(async () => {
      if (mode === 'sign-up') {
        const { needsConfirmation } = await useSync.getState().signUp(draftEmail, password);
        if (needsConfirmation) {
          setConfirmEmail(draftEmail.trim());
          setMode('sign-in');
          return;
        }
      } else {
        await useSync.getState().signIn(draftEmail, password);
      }
      setPassword('');
      setConfirmEmail(null);
    });
  };

  const input = 'min-h-11 w-full rounded-full border border-line bg-surface px-4 text-ink sm:w-72';

  return (
    <section aria-labelledby="sync-title" className="rounded-2xl border border-line bg-surface px-5 py-4">
      <h2 id="sync-title" className="font-medium">
        {t('sync.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('sync.privacy')}</p>

      {status === 'unavailable' && <p className="mt-3 text-sm">{t('sync.unavailable')}</p>}

      {status !== 'unavailable' && !email && (
        <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-2">
          {confirmEmail && <p className="text-sm">{t('sync.confirmEmail', { email: confirmEmail })}</p>}
          <input
            type="email"
            required
            autoComplete="email"
            aria-label={t('sync.email')}
            placeholder={t('sync.email')}
            value={draftEmail}
            onChange={(e) => setDraftEmail(e.target.value)}
            className={input}
          />
          <input
            type="password"
            required
            minLength={mode === 'sign-up' ? 8 : undefined}
            autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
            aria-label={t('sync.password')}
            placeholder={t('sync.password')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={busy}>
              {mode === 'sign-up' ? t('sync.signUp') : t('sync.signIn')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMode(mode === 'sign-up' ? 'sign-in' : 'sign-up')}
            >
              {mode === 'sign-up' ? t('sync.haveAccount') : t('sync.noAccount')}
            </Button>
          </div>
        </form>
      )}

      {email && (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm">{t('sync.signedInAs', { email })}</p>
          <p role="status" className="text-sm text-muted">
            {status === 'idle' || status === 'syncing' || status === 'offline' || status === 'error'
              ? t(`sync.status.${status}`)
              : null}
            {status === 'idle' && lastSyncAt
              ? ` · ${t('sync.lastAt', {
                  time: new Date(lastSyncAt).toLocaleTimeString(language, {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                })}`
              : null}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy || status === 'syncing'}
              onClick={() => void run(() => useSync.getState().syncNow())}
            >
              {t('sync.now')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void run(() => useSync.getState().signOut())}
            >
              {t('sync.signOut')}
            </Button>
          </div>
          <p className="text-xs text-muted">{t('sync.signOutHint')}</p>
        </div>
      )}

      {failure && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {t('sync.failed', { message: failure })}
        </p>
      )}
    </section>
  );
}
