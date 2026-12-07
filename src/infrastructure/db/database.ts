import Dexie, { type EntityTable } from 'dexie';
import type { AudioFile, Book, PlaybackState } from '../../domain/types';

/** Raw audio bytes, used only when OPFS is unavailable (fallback backend). */
export interface StoredBlob {
  id: string;
  blob: Blob;
}

export class BookByBookDatabase extends Dexie {
  books!: EntityTable<Book, 'id'>;
  audioFiles!: EntityTable<AudioFile, 'id'>;
  playback!: EntityTable<PlaybackState, 'bookId'>;
  blobs!: EntityTable<StoredBlob, 'id'>;

  constructor(name = 'bookbybook') {
    super(name);
    // Schema changes must add a new version() with an upgrade, never edit v1.
    this.version(1).stores({
      books: 'id, title, updatedAt',
      audioFiles: 'id, bookId, &fingerprint, [bookId+index]',
      playback: 'bookId, updatedAt',
      blobs: 'id',
    });
  }
}
