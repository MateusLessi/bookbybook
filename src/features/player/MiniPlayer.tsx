import { Pause, Play } from 'lucide-react';
import { progressFraction } from '../../domain/progress';
import { IconButton } from '../../ui/Button';
import { WorkCover } from '../covers/WorkCover';
import { ProgressBar } from '../../ui/ProgressBar';
import { useSettings } from '../settings/settingsStore';
import { usePlayer } from './playerStore';

/** Persistent compact player for phones and portrait tablets. Tap to expand. */
export function MiniPlayer() {
  const t = useSettings((s) => s.t);
  const { current, snapshot: s, toggle, setExpanded } = usePlayer();
  if (!current) return null;
  return (
    <div className="border-t border-line bg-surface" aria-label={t('player.label')} role="region">
      <ProgressBar value={progressFraction(s.positionSec, s.durationSec)} className="rounded-none" />
      <div className="flex items-center gap-3 px-4 py-2">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={t('player.expand')}
        >
          <WorkCover work={current.work} size="sm" className="w-11 rounded-md" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium" data-testid="now-playing">
              {current.work.title}
            </span>
            <span className="block truncate text-xs text-muted">
              {current.work.author ?? t('library.unknownAuthor')}
            </span>
          </span>
        </button>
        <IconButton
          label={s.playing ? t('player.pause') : t('player.play')}
          onClick={toggle}
          variant="primary"
          data-testid="play-toggle"
        >
          {s.playing ? (
            <Pause size={20} aria-hidden="true" />
          ) : (
            <Play size={20} aria-hidden="true" className="translate-x-px" />
          )}
        </IconButton>
      </div>
    </div>
  );
}
