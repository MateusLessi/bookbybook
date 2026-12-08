import { BookByBookDatabase } from '../infrastructure/db/database';
import {
  DexieBookmarkRepository,
  DexieTextRepository,
  DexieCoverStore,
  DexieLibraryRepository,
  DexiePlaybackRepository,
} from '../infrastructure/db/dexieRepositories';
import { DexieSettingsRepository } from '../infrastructure/db/dexieSettingsRepository';
import { quickFingerprint } from '../infrastructure/storage/fingerprint';
import { IndexedDbFileStore } from '../infrastructure/storage/indexedDbFileStore';
import { isOpfsWritableSupported, OpfsFileStore } from '../infrastructure/storage/opfsFileStore';
import type { Clock, FileStore } from '../domain/ports';
import type { StorageBackend } from '../domain/types';

/**
 * Composition root: the only place that knows which concrete adapters are used.
 * Swapping Dexie/OPFS for native storage later means changing this file only.
 */
const db = new BookByBookDatabase();
const clock: Clock = { now: () => Date.now() };

// The backend is chosen per device. A file is always read back through the
// backend recorded in AudioFile.storage.
const opfs = isOpfsWritableSupported() ? new OpfsFileStore() : null;
const idb = new IndexedDbFileStore(db);

export const container = {
  db,
  clock,
  library: new DexieLibraryRepository(db),
  playback: new DexiePlaybackRepository(db),
  settings: new DexieSettingsRepository(db),
  covers: new DexieCoverStore(db),
  bookmarks: new DexieBookmarkRepository(db),
  texts: new DexieTextRepository(db),
  fileStore: (opfs ?? idb) as FileStore,
  fileStoreFor: (backend: StorageBackend): FileStore => (backend === 'opfs' && opfs ? opfs : idb),
  fingerprint: quickFingerprint,
  newId: () => crypto.randomUUID(),
};
