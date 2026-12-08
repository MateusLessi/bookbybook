import { useState } from 'react';
import { BOOKMARK_LIMITS } from '../../domain/bookmarks';
import { formatClock } from '../../domain/progress';
import type { Bookmark } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useSettings } from '../settings/settingsStore';
import { useBookmarks } from './bookmarksStore';

/** Edits the bookmark in `useBookmarks().editing` (title + note). */
export function BookmarkDialog() {
  const editing = useBookmarks((s) => s.editing);
  return editing ? <BookmarkForm key={editing.id} bookmark={editing} /> : null;
}

function BookmarkForm({ bookmark }: { bookmark: Bookmark }) {
  const t = useSettings((s) => s.t);
  const { save, remove, setEditing } = useBookmarks();
  const [title, setTitle] = useState(bookmark.title);
  const [note, setNote] = useState(bookmark.note);
  const close = () => setEditing(null);

  return (
    <Dialog
      open
      onClose={close}
      title={t('bookmarks.editTitle', { time: formatClock(bookmark.positionSec) })}
      actions={
        <>
          <Button
            className="mr-auto text-danger"
            onClick={() => {
              void remove(bookmark.id);
            }}
          >
            {t('bookmarks.delete')}
          </Button>
          <Button onClick={close}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              void save(bookmark, { title, note }).then(close);
            }}
          >
            {t('edit.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t('bookmarks.titleLabel')}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={BOOKMARK_LIMITS.title}
            placeholder={t('bookmarks.titlePlaceholder')}
            className="min-h-11 rounded-xl border border-line bg-bg px-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t('bookmarks.noteLabel')}</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={BOOKMARK_LIMITS.note}
            rows={5}
            className="rounded-xl border border-line bg-bg px-3 py-2"
          />
        </label>
      </div>
    </Dialog>
  );
}
