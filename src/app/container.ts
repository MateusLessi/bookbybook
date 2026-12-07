import { BookByBookDatabase } from '../infrastructure/db/database';
import { DexieLibraryRepository, DexiePlaybackRepository } from '../infrastructure/db/dexieRepositories';
import { quickFingerprint } from '../infrastructure/storage/fingerprint';
import { IndexedDbFileStore } from '../infrastructure/storage/indexedDbFileStore';
import { isOpfsWritableSupported, OpfsFileStore } from '../infrastructure/storage/opfsFileStore';
import type { Clock, FileStore } from '../domain/ports';

/**
 * Composition root: the only place that knows which concrete adapters are used.
 * Swapping Dexie/OPFS for native storage later means changing this file only.
 */
const db = new BookByBookDatabase();
const clock: Clock = { now: () => Date.now() };

// Note: the backend is chosen per device. A file stored with one backend is
// always read back through the backend recorded in AudioFile.storage.
const opfs = isOpfsWritableSupported() ? new OpfsFileStore() : null;
const idb = new IndexedDbFileStore(db);
const preferredFileStore: FileStore = opfs ?? idb;

export const container = {
  db,
  clock,
  library: new DexieLibraryRepository(db),
  playback: new DexiePlaybackRepository(db),
  fileStore: preferredFileStore,
  fileStoreFor: (backend: FileStore['backend']): FileStore => (backend === 'opfs' && opfs ? opfs : idb),
  fingerprint: quickFingerprint,
  newId: () => crypto.randomUUID(),
};
