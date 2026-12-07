import type { LibraryRepository, PlaybackRepository } from '../../domain/ports';
import type { AudioFile, AudioFileId, Book, BookId, PlaybackState } from '../../domain/types';
import type { BookByBookDatabase } from './database';

export class DexieLibraryRepository implements LibraryRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  listBooks(): Promise<Book[]> {
    return this.db.books.orderBy('updatedAt').reverse().toArray();
  }

  getBook(id: BookId): Promise<Book | undefined> {
    return this.db.books.get(id);
  }

  filesOf(bookId: BookId): Promise<AudioFile[]> {
    return this.db.audioFiles.where('[bookId+index]').between([bookId, 0], [bookId, Infinity]).toArray();
  }

  findFileByFingerprint(fingerprint: string): Promise<AudioFile | undefined> {
    return this.db.audioFiles.where('fingerprint').equals(fingerprint).first();
  }

  async saveBookWithFiles(book: Book, files: AudioFile[]): Promise<void> {
    await this.db.transaction('rw', this.db.books, this.db.audioFiles, async () => {
      await this.db.books.put(book);
      await this.db.audioFiles.bulkPut(files);
    });
  }

  async updateFileDuration(id: AudioFileId, durationSec: number): Promise<void> {
    await this.db.audioFiles.update(id, { durationSec });
  }

  async deleteBook(id: BookId): Promise<void> {
    await this.db.transaction('rw', this.db.books, this.db.audioFiles, this.db.playback, async () => {
      await this.db.audioFiles.where('bookId').equals(id).delete();
      await this.db.playback.delete(id);
      await this.db.books.delete(id);
    });
  }
}

export class DexiePlaybackRepository implements PlaybackRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  get(bookId: BookId): Promise<PlaybackState | undefined> {
    return this.db.playback.get(bookId);
  }

  async save(state: PlaybackState): Promise<void> {
    await this.db.playback.put(state);
  }
}
