import Dexie from 'dexie';
import { DomainError } from '../../domain/errors';
import type { FileStore } from '../../domain/ports';
import type { BookByBookDatabase } from '../db/database';

/**
 * Fallback for browsers without main-thread OPFS writes (e.g. iOS < 26).
 * Stores the File as a Blob in IndexedDB (never as Base64). The browser keeps the
 * Blob on disk and returns a disk-backed Blob on read, so playback does not need
 * the whole file in RAM.
 */
export class IndexedDbFileStore implements FileStore {
  readonly backend = 'indexeddb' as const;

  constructor(private readonly db: BookByBookDatabase) {}

  async put(id: string, file: Blob): Promise<void> {
    try {
      await this.db.blobs.put({ id, blob: file });
    } catch (error) {
      if (error instanceof Dexie.QuotaExceededError) {
        throw new DomainError('storage-full', 'Não há espaço suficiente no dispositivo para este arquivo.');
      }
      throw error;
    }
  }

  async get(id: string): Promise<Blob | null> {
    return (await this.db.blobs.get(id))?.blob ?? null;
  }

  async remove(id: string): Promise<void> {
    await this.db.blobs.delete(id);
  }
}
