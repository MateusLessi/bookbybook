import { Moon } from 'lucide-react';
import { useState } from 'react';
import { SLEEP_TIMER_MINUTES } from '../../application/sleepTimer';
import { formatClock } from '../../domain/progress';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Dialog } from '../../ui/Dialog';
import { useSettings } from '../settings/settingsStore';
import { usePlayer } from './playerStore';

/** Moon button: shows the remaining time when active and opens the timer choices. */
export function SleepTimerButton({ multiChapter }: { multiChapter: boolean }) {
  const t = useSettings((s) => s.t);
  const sleep = usePlayer((s) => s.sleep);
  const setSleepTimer = usePlayer((s) => s.setSleepTimer);
  const [open, setOpen] = useState(false);

  const status =
    sleep.mode === 'duration'
      ? formatClock(Math.ceil(sleep.remainingMs / 1000))
      : sleep.mode === 'end-of-chapter'
        ? t('sleep.endOfChapterShort')
        : null;

  const choose = (choice: number | 'end-of-chapter' | null) => {
    setSleepTimer(choice);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={status ? t('sleep.activeLabel', { status }) : t('sleep.label')}
        data-testid="sleep-timer"
        className={cx(
          'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2 text-sm tabular-nums transition hover:bg-surface-2',
          status ? 'text-accent' : 'text-ink',
        )}
      >
        <Moon size={20} aria-hidden="true" />
        {status && <span aria-hidden="true">{status}</span>}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('sleep.title')}
        actions={<Button onClick={() => setOpen(false)}>{t('common.close')}</Button>}
      >
        <div className="grid grid-cols-3 gap-2">
          {SLEEP_TIMER_MINUTES.map((m) => (
            <Button key={m} onClick={() => choose(m)}>
              {t('sleep.minutes', { minutes: m })}
            </Button>
          ))}
        </div>
        {multiChapter && (
          <Button className="mt-2 w-full" onClick={() => choose('end-of-chapter')}>
            {t('sleep.endOfChapter')}
          </Button>
        )}
        {sleep.mode !== 'off' && (
          <Button className="mt-2 w-full text-danger" onClick={() => choose(null)}>
            {t('sleep.off')}
          </Button>
        )}
        <p className="mt-3 text-xs text-muted">{t('sleep.hint')}</p>
      </Dialog>
    </>
  );
}
