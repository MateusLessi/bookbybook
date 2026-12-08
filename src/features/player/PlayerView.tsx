import {
  BookmarkPlus,
  BookOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { useEffect } from 'react';
import { formatClock, PLAYBACK_RATES as RATES } from '../../domain/progress';
import { IconButton } from '../../ui/Button';
import { readerHref } from '../../app/router';
import { useReader } from '../reader/readerStore';
import { BookmarkList } from '../bookmarks/BookmarkList';
import { useBookmarks } from '../bookmarks/bookmarksStore';
import { WorkCover } from '../covers/WorkCover';
import { cx } from '../../ui/cx';
import { useSettings } from '../settings/settingsStore';
import { usePlayer } from './playerStore';
import { SleepTimerButton } from './SleepTimerButton';

/** Full player content, used in the tablet/desktop side panel and the mobile full-screen sheet. */
export function PlayerView({ className }: { className?: string }) {
  const t = useSettings((s) => s.t);
  const { skipBackSec, skipForwardSec } = useSettings((s) => s.settings);
  const { current, snapshot: s, toggle, skip, seek, setRate, close, chapters, chapterIndex } = usePlayer();
  const { previousChapter, nextChapter, goToChapter } = usePlayer();
  const allBookmarks = useBookmarks((b) => b.views);
  const addBookmark = useBookmarks((b) => b.addHere);
  const refreshBookmarks = useBookmarks((b) => b.refresh);
  const bookmarksLoaded = useBookmarks((b) => b.loaded);
  useEffect(() => {
    if (!bookmarksLoaded) void refreshBookmarks();
  }, [bookmarksLoaded, refreshBookmarks]);
  if (!current) return null;
  const readHere = () => {
    const bookFraction = multi ? current.fraction : duration > 0 ? s.positionSec / duration : 0;
    usePlayer.getState().setExpanded(false);
    window.location.hash = readerHref(current.work.id);
    void useReader.getState().open(current.work.id, { audioChapter: chapterIndex, bookFraction });
  };
  const bookmarks = allBookmarks.filter((v) => v.bookmark.editionId === current.audioEdition?.id);
  const duration = s.durationSec ?? 0;
  const multi = chapters.length > 1;

  return (
    <div className={cx('flex flex-col gap-5', className)}>
      <WorkCover work={current.work} size="lg" className="mx-auto w-full max-w-72" />
      <div className="text-center">
        <p className="font-display text-xl" data-testid="now-playing">
          {current.work.title}
        </p>
        <p className="text-sm text-muted">{current.work.author ?? t('library.unknownAuthor')}</p>
        {multi && (
          <p className="mt-1 text-xs text-muted" data-testid="chapter">
            {t('player.chapterOf', { chapter: chapterIndex + 1, total: chapters.length })}
            {chapters[chapterIndex] ? ` · ${chapters[chapterIndex].name}` : ''}
          </p>
        )}
      </div>

      <div>
        <input
          type="range"
          className="w-full"
          min={0}
          max={duration || 0}
          step={1}
          value={Math.min(s.positionSec, duration)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label={t('player.position')}
          aria-valuetext={t('player.positionText', {
            elapsed: formatClock(s.positionSec),
            total: formatClock(duration),
          })}
        />
        <div className="flex justify-between text-xs text-muted tabular-nums">
          <span data-testid="elapsed">{formatClock(s.positionSec)}</span>
          <span>{formatClock(duration)}</span>
          <span>{t('player.remaining', { time: formatClock(duration - s.positionSec) })}</span>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 sm:gap-4">
        {multi && (
          <IconButton label={t('player.previousChapter')} onClick={() => void previousChapter()}>
            <SkipBack size={20} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label={t('player.back', { seconds: skipBackSec })} onClick={() => skip(-1)}>
          <RotateCcw size={22} aria-hidden="true" />
          <span className="sr-only">{skipBackSec}</span>
        </IconButton>
        <IconButton
          label={s.playing ? t('player.pause') : t('player.play')}
          onClick={toggle}
          variant="primary"
          size="lg"
          data-testid="play-toggle"
        >
          {s.playing ? (
            <Pause size={28} aria-hidden="true" />
          ) : (
            <Play size={28} aria-hidden="true" className="translate-x-0.5" />
          )}
        </IconButton>
        <IconButton label={t('player.forward', { seconds: skipForwardSec })} onClick={() => skip(1)}>
          <RotateCw size={22} aria-hidden="true" />
        </IconButton>
        {multi && (
          <IconButton
            label={t('player.nextChapter')}
            onClick={() => void nextChapter()}
            disabled={chapterIndex >= chapters.length - 1}
          >
            <SkipForward size={20} aria-hidden="true" />
          </IconButton>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          {t('player.speed')}
          <select
            value={RATES.includes(s.playbackRate) ? s.playbackRate : 1}
            onChange={(e) => setRate(Number(e.target.value))}
            className="min-h-11 rounded-full border border-line bg-surface px-3 text-ink"
          >
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
        <span className="flex items-center">
          {current.textEdition && (
            <IconButton label={t('player.readHere')} onClick={readHere} data-testid="read-here">
              <BookOpen size={20} aria-hidden="true" />
            </IconButton>
          )}
          <SleepTimerButton multiChapter={multi} />
          <IconButton
            label={t('bookmarks.add')}
            onClick={() => void addBookmark()}
            data-testid="add-bookmark"
          >
            <BookmarkPlus size={20} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('player.close')} onClick={() => void close()} className="text-muted">
            <Square size={18} aria-hidden="true" />
          </IconButton>
        </span>
      </div>

      {multi && (
        <details className="rounded-2xl border border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
            {t('player.chapters')} ({chapters.length})
          </summary>
          <ol className="max-h-64 overflow-auto px-2 pb-2">
            {chapters.map((c, i) => (
              <li key={`${String(i)}-${c.name}`}>
                <button
                  type="button"
                  onClick={() => void goToChapter(i)}
                  aria-current={i === chapterIndex ? 'true' : undefined}
                  className={cx(
                    'flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left text-sm hover:bg-surface-2',
                    i === chapterIndex && 'font-medium text-accent',
                  )}
                >
                  <span className="w-6 shrink-0 text-right text-xs text-muted tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {c.durationSec !== null && (
                    <span className="text-xs text-muted tabular-nums">{formatClock(c.durationSec)}</span>
                  )}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}

      {bookmarks.length > 0 && (
        <details className="rounded-2xl border border-line" data-testid="player-bookmarks">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
            {t('bookmarks.title')} ({bookmarks.length})
          </summary>
          <div className="max-h-64 overflow-auto px-2 pb-2">
            <BookmarkList views={bookmarks} />
          </div>
        </details>
      )}
    </div>
  );
}
