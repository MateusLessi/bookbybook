import { create } from 'zustand';
import { container } from '../../app/container';
import { addBookmark, listBookmarkViews, updateBookmark } from '../../application/bookmarks';
import type { BookmarkView } from '../../domain/bookmarks';
import type { Bookmark, BookmarkId } from '../../domain/types';
import { usePlayer } from '../player/playerStore';

interface BookmarksState {
  /** Every bookmark with book/chapter context, in reading order. */
  views: BookmarkView[];
  loaded: boolean;
  /** Bookmark open in the edit dialog (e.g. right after creating it). */
  editing: Bookmark | null;
  refresh: () => Promise<void>;
  /** Creates a bookmark where the player is now and opens it for editing. */
  addHere: () => Promise<Bookmark | null>;
  save: (bookmark: Bookmark, edit: { title: string; note: string }) => Promise<void>;
  remove: (id: BookmarkId) => Promise<void>;
  setEditing: (bookmark: Bookmark | null) => void;
}

export const useBookmarks = create<BookmarksState>((set, get) => ({
  views: [],
  loaded: false,
  editing: null,

  async refresh() {
    set({ views: await listBookmarkViews(container), loaded: true });
  },

  async addHere() {
    const at = usePlayer.getState().position();
    if (!at) return null;
    const bookmark = await addBookmark(at, container);
    await get().refresh();
    set({ editing: bookmark });
    return bookmark;
  },

  async save(bookmark, edit) {
    await updateBookmark(bookmark, edit, container);
    await get().refresh();
  },

  async remove(id) {
    await container.bookmarks.remove(id);
    if (get().editing?.id === id) set({ editing: null });
    await get().refresh();
  },

  setEditing: (editing) => {
    set({ editing });
  },
}));
