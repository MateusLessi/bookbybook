import type { AudioFile, AudioFileId, Book, BookId, PlaybackState, StorageBackend } from './types';

/**
 * Ports (interfaces) the application depends on. Concrete adapters live in
 * src/infrastructure. Business rules never import Dexie, OPFS or the DOM directly,
 * which keeps them testable and reusable by a future native client.
 */

export interface FileStore {
  readonly backend: StorageBackend;
  /** Streams the file into local storage without loading it fully in memory. */
  put(id: AudioFileId, file: Blob): Promise<void>;
  /** Returns a disk-backed Blob (or null if missing on this device). */
  get(id: AudioFileId): Promise<Blob | null>;
  remove(id: AudioFileId): Promise<void>;
}

export interface LibraryRepository {
  listBooks(): Promise<Book[]>;
  getBook(id: BookId): Promise<Book | undefined>;
  filesOf(bookId: BookId): Promise<AudioFile[]>;
  findFileByFingerprint(fingerprint: string): Promise<AudioFile | undefined>;
  saveBookWithFiles(book: Book, files: AudioFile[]): Promise<void>;
  updateFileDuration(id: AudioFileId, durationSec: number): Promise<void>;
  deleteBook(id: BookId): Promise<void>;
}

export interface PlaybackRepository {
  get(bookId: BookId): Promise<PlaybackState | undefined>;
  save(state: PlaybackState): Promise<void>;
}

export interface Clock {
  now(): number;
}

export interface AudioEngineSnapshot {
  playing: boolean;
  positionSec: number;
  durationSec: number | null;
  playbackRate: number;
}

export type AudioEngineEvent = 'timeupdate' | 'play' | 'pause' | 'seeked' | 'ratechange' | 'loadedmetadata' | 'ended' | 'error';

/** Abstraction over the platform player (HTMLMediaElement today, native later). */
export interface AudioEngine {
  load(source: Blob, startAtSec: number, playbackRate: number): Promise<void>;
  unload(): void;
  play(): Promise<void>;
  pause(): void;
  seek(positionSec: number): void;
  setPlaybackRate(rate: number): void;
  snapshot(): AudioEngineSnapshot;
  on(event: AudioEngineEvent, listener: () => void): () => void;
}
