import { Pencil } from 'lucide-react';
import { bookmarkLocation, type BookmarkView } from '../../domain/bookmarks';
import { IconButton } from '../../ui/Button';
import { useLibrary } from '../library/libraryStore';
import { usePlayer } from '../player/playerStore';
import { useSettings } from '../settings/settingsStore';
import { useBookmarks } from './bookmarksStore';

/** Bookmarks as tappable rows: tap jumps there and plays; the pencil edits. */
export function BookmarkList({
  views,
  showBook = false,
}: {
  views: readonly BookmarkView[];
  showBook?: boolean;
}) {
  const t = useSettings((s) => s.t);
  const setEditing = useBookmarks((s) => s.setEditing);
  const jumpTo = usePlayer((s) => s.jumpTo);
  const chapter = (n: number) => t('bookmarks.chapter', { chapter: n });

  const jump = (view: BookmarkView) => {
    const item = useLibrary.getState().items.find((i) => i.work.id === view.bookmark.workId);
    if (item) void jumpTo(item, view.bookmark.fileId, view.bookmark.positionSec);
  };

  return (
    <ul className="flex flex-col gap-1" data-testid="bookmark-list">
      {views.map((view) => {
        const { bookmark } = view;
        const where = bookmarkLocation(view, chapter);
        return (
          <li key={bookmark.id} className="flex items-start gap-1 rounded-xl hover:bg-surface-2">
            <button
              type="button"
              onClick={() => {
                jump(view);
              }}
              aria-label={t('bookmarks.jump', { where, title: bookmark.title || where })}
              className="flex min-h-11 min-w-0 flex-1 flex-col items-start px-3 py-2 text-left text-sm"
            >
              {showBook && <span className="text-xs text-muted">{view.workTitle}</span>}
              <span className="flex w-full items-baseline gap-2">
                <span className="shrink-0 text-xs text-accent tabular-nums">{where}</span>
                <span className="min-w-0 truncate font-medium">{bookmark.title}</span>
              </span>
              {bookmark.note && (
                <span className="line-clamp-3 whitespace-pre-line text-muted">{bookmark.note}</span>
              )}
            </button>
            <IconButton
              label={t('bookmarks.editLabel', { where })}
              onClick={() => {
                setEditing(bookmark);
              }}
              className="size-11 shrink-0 text-muted"
            >
              <Pencil size={16} aria-hidden="true" />
            </IconButton>
          </li>
        );
      })}
    </ul>
  );
}
