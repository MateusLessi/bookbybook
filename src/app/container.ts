import { BookByBookDatabase } from '../infrastructure/db/database';
import {
  DexieBookmarkRepository,
  DexieTextRepository,
  DexieCoverStore,
  DexieLibraryRepository,
  DexiePlaybackRepository,
} from '../infrastructure/db/dexieRepositories';
import { LocalSyncBridge, type BridgeDeps } from '../application/syncBridge';
import { SyncEngine } from '../application/syncEngine';
import { withSyncMarks } from '../application/syncMarks';
import { DexieSyncStore } from '../infrastructure/sync/dexieSyncStore';
import { SupabaseSync, supabaseConfigFromEnv } from '../infrastructure/sync/supabaseSync';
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

// Repositories as stored. Sync applies remote changes through these.
const base = {
  library: new DexieLibraryRepository(db),
  playback: new DexiePlaybackRepository(db),
  texts: new DexieTextRepository(db),
  bookmarks: new DexieBookmarkRepository(db),
};

/** Overridden by the player to ask before jumping to another device's position. */
const syncHooks: Pick<BridgeDeps, 'beforePlaybackApply' | 'beforeReadingApply'> = {};
const bridge = new LocalSyncBridge({
  ...base,
  clock,
  beforePlaybackApply: (editionId, remote) => syncHooks.beforePlaybackApply?.(editionId, remote) ?? true,
  beforeReadingApply: (editionId) => syncHooks.beforeReadingApply?.(editionId) ?? true,
});
const syncStore = new DexieSyncStore(db);
const supabaseConfig = supabaseConfigFromEnv(import.meta.env);
const sync = new SyncEngine({
  store: syncStore,
  bridge,
  clock,
  nodeId: () => crypto.randomUUID().slice(0, 8),
});

// What the app uses: every local change of synced data is recorded for the next sync.
const repos = withSyncMarks(base, bridge, (kind, key) => {
  void sync.markLocal(kind, key);
});

export const container = {
  db,
  clock,
  ...repos,
  settings: new DexieSettingsRepository(db),
  covers: new DexieCoverStore(db),
  sync,
  syncStore,
  syncBridge: bridge,
  syncHooks,
  /** Null when this build has no sync server configured. */
  remote: supabaseConfig ? new SupabaseSync(supabaseConfig) : null,
  fileStore: (opfs ?? idb) as FileStore,
  fileStoreFor: (backend: StorageBackend): FileStore => (backend === 'opfs' && opfs ? opfs : idb),
  fingerprint: quickFingerprint,
  newId: () => crypto.randomUUID(),
};
