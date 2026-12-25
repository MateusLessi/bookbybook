import type { StoredRecord, SyncStore } from '../../application/syncEngine';
import type { Hlc } from '../../domain/hlc';
import { recordId } from '../../domain/sync';
import type { BookByBookDatabase } from '../db/database';

/** Sync bookkeeping in IndexedDB. Record counts are small (books × kinds + bookmarks): scans are fine. */
export class DexieSyncStore implements SyncStore {
  constructor(private readonly db: BookByBookDatabase) {}

  async getClock(): Promise<Hlc | null> {
    return ((await this.db.syncMeta.get('clock'))?.value as Hlc | undefined) ?? null;
  }
  async saveClock(clock: Hlc): Promise<void> {
    await this.db.syncMeta.put({ key: 'clock', value: clock });
  }
  async get(id: string): Promise<StoredRecord | undefined> {
    return this.db.syncRecords.get(id);
  }
  async put(records: StoredRecord[]): Promise<void> {
    await this.db.syncRecords.bulkPut(records.map((r) => ({ ...r, id: recordId(r) })));
  }
  listUnpushed(): Promise<StoredRecord[]> {
    return this.db.syncRecords.filter((r) => r.hlc > r.pushedHlc).toArray();
  }
  listUnapplied(): Promise<StoredRecord[]> {
    return this.db.syncRecords.filter((r) => !r.applied).toArray();
  }
  async getCursor(): Promise<string | null> {
    return ((await this.db.syncMeta.get('cursor'))?.value as string | undefined) ?? null;
  }
  async setCursor(cursor: string | null): Promise<void> {
    await this.db.syncMeta.put({ key: 'cursor', value: cursor });
  }
  /** Forget everything sync-related (signing out / switching account). Local books stay. */
  async reset(): Promise<void> {
    await this.db.transaction('rw', [this.db.syncRecords, this.db.syncMeta], async () => {
      await this.db.syncRecords.clear();
      await this.db.syncMeta.clear();
    });
  }
}
