import type {
  BookmarkRepository,
  LibraryRepository,
  PlaybackRepository,
  TextRepository,
} from '../domain/ports';
import type { SyncKind } from '../domain/sync';
import type { LocalSyncBridge } from './syncBridge';

type Mark = (kind: SyncKind, key: string) => void;

/**
 * Wraps repositories so every local change of synced data is recorded for the
 * next sync. Remote changes are applied through the unwrapped repositories, so
 * they are not echoed back. Marking is best effort and never blocks a save.
 */
export function withSyncMarks<
  R extends {
    library: LibraryRepository;
    playback: PlaybackRepository;
    texts: TextRepository;
    bookmarks: BookmarkRepository;
  },
>(repos: R, bridge: LocalSyncBridge, mark: Mark): R {
  const safely = (fn: () => Promise<void>) => {
    fn().catch((error: unknown) => {
      console.warn('[bookbybook] sync mark failed', error);
    });
  };
  const playbackKeys = new Map<string, string | null>();

  const library: LibraryRepository = Object.create(repos.library) as LibraryRepository;
  library.updateWork = async (id, patch) => {
    await repos.library.updateWork(id, patch);
    if ('title' in patch || 'author' in patch || 'description' in patch) {
      safely(async () => {
        const key = await bridge.workKey(id);
        if (key) mark('work', key);
      });
    }
  };

  const playback: PlaybackRepository = Object.create(repos.playback) as PlaybackRepository;
  playback.save = async (state) => {
    await repos.playback.save(state);
    safely(async () => {
      if (!playbackKeys.has(state.editionId))
        playbackKeys.set(state.editionId, await bridge.playbackKey(state.editionId));
      const key = playbackKeys.get(state.editionId);
      if (key) mark('playback', key);
    });
  };

  const texts: TextRepository = Object.create(repos.texts) as TextRepository;
  texts.saveReading = async (state) => {
    await repos.texts.saveReading(state);
    safely(async () => {
      const doc = await repos.texts.documentOf(state.editionId);
      if (doc) mark('reading', doc.fingerprint);
    });
  };

  const bookmarks: BookmarkRepository = Object.create(repos.bookmarks) as BookmarkRepository;
  bookmarks.save = async (b) => {
    await repos.bookmarks.save(b);
    mark('bookmark', b.id);
  };
  bookmarks.remove = async (id) => {
    await repos.bookmarks.remove(id);
    mark('bookmark', id);
  };

  return { ...repos, library, playback, texts, bookmarks };
}
