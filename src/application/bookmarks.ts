import { BOOKMARK_LIMITS, compareBookmarkViews, type BookmarkView } from '../domain/bookmarks';
import type { BookmarkRepository, Clock, LibraryRepository } from '../domain/ports';
import type { AudioFileId, Bookmark, EditionId, WorkId } from '../domain/types';

export interface BookmarkDeps {
  bookmarks: BookmarkRepository;
  library: LibraryRepository;
  clock: Clock;
  newId: () => string;
}

const cleanTitle = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, BOOKMARK_LIMITS.title);
const cleanNote = (n: string) => n.trim().slice(0, BOOKMARK_LIMITS.note);

/** Creates a bookmark at a position of a chapter. Title and note are optional. */
export async function addBookmark(
  input: {
    workId: WorkId;
    editionId: EditionId;
    fileId: AudioFileId;
    positionSec: number;
    title?: string;
    note?: string;
  },
  deps: Pick<BookmarkDeps, 'bookmarks' | 'clock' | 'newId'>,
): Promise<Bookmark> {
  const now = deps.clock.now();
  const bookmark: Bookmark = {
    id: deps.newId(),
    workId: input.workId,
    editionId: input.editionId,
    fileId: input.fileId,
    positionSec: Math.max(0, Math.round(input.positionSec * 10) / 10),
    title: cleanTitle(input.title ?? ''),
    note: cleanNote(input.note ?? ''),
    createdAt: now,
    updatedAt: now,
  };
  await deps.bookmarks.save(bookmark);
  return bookmark;
}

export async function updateBookmark(
  bookmark: Bookmark,
  edit: { title: string; note: string },
  deps: Pick<BookmarkDeps, 'bookmarks' | 'clock'>,
): Promise<Bookmark> {
  const updated = {
    ...bookmark,
    title: cleanTitle(edit.title),
    note: cleanNote(edit.note),
    updatedAt: deps.clock.now(),
  };
  await deps.bookmarks.save(updated);
  return updated;
}

/** All bookmarks (or one edition's) with book and chapter context, in reading order. */
export async function listBookmarkViews(
  deps: Pick<BookmarkDeps, 'bookmarks' | 'library'>,
  editionId?: EditionId,
): Promise<BookmarkView[]> {
  const all = editionId ? await deps.bookmarks.listByEdition(editionId) : await deps.bookmarks.listAll();
  const works = new Map((await deps.library.listWorks()).map((w) => [w.id, w]));
  const chapterIds = new Map<EditionId, AudioFileId[]>();
  const views: BookmarkView[] = [];
  for (const bookmark of all) {
    const work = works.get(bookmark.workId);
    if (!work) continue; // orphan (book deleted): never shown
    let ids = chapterIds.get(bookmark.editionId);
    if (!ids) {
      ids = (await deps.library.filesOf(bookmark.editionId)).map((f) => f.id);
      chapterIds.set(bookmark.editionId, ids);
    }
    views.push({
      bookmark,
      workTitle: work.title,
      workAuthor: work.author,
      chapterIndex: ids.indexOf(bookmark.fileId),
      chapterCount: ids.length,
    });
  }
  return views.sort(compareBookmarkViews);
}
