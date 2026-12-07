import type { Clock, FileStore, LibraryRepository, PlaybackRepository } from '../../src/domain/ports';
import type { AudioFile, Book, PlaybackState } from '../../src/domain/types';

export class FakeClock implements Clock {
  constructor(public time = 1_000_000) {}
  now() {
    return this.time;
  }
  advance(ms: number) {
    this.time += ms;
  }
}

export class InMemoryPlaybackRepository implements PlaybackRepository {
  readonly saves: PlaybackState[] = [];
  private readonly states = new Map<string, PlaybackState>();
  async get(bookId: string) {
    return this.states.get(bookId);
  }
  async save(state: PlaybackState) {
    this.saves.push(state);
    this.states.set(state.bookId, state);
  }
}

export class InMemoryFileStore implements FileStore {
  readonly backend = 'indexeddb' as const;
  readonly blobs = new Map<string, Blob>();
  failWith: Error | null = null;
  async put(id: string, file: Blob) {
    if (this.failWith) throw this.failWith;
    this.blobs.set(id, file);
  }
  async get(id: string) {
    return this.blobs.get(id) ?? null;
  }
  async remove(id: string) {
    this.blobs.delete(id);
  }
}

export class InMemoryLibrary implements LibraryRepository {
  readonly books = new Map<string, Book>();
  readonly files = new Map<string, AudioFile>();
  async listBooks() {
    return [...this.books.values()];
  }
  async getBook(id: string) {
    return this.books.get(id);
  }
  async filesOf(bookId: string) {
    return [...this.files.values()].filter((f) => f.bookId === bookId).sort((a, b) => a.index - b.index);
  }
  async findFileByFingerprint(fp: string) {
    return [...this.files.values()].find((f) => f.fingerprint === fp);
  }
  async saveBookWithFiles(book: Book, files: AudioFile[]) {
    this.books.set(book.id, book);
    files.forEach((f) => this.files.set(f.id, f));
  }
  async updateFileDuration(id: string, durationSec: number) {
    const f = this.files.get(id);
    if (f) f.durationSec = durationSec;
  }
  async deleteBook(id: string) {
    this.books.delete(id);
  }
}
