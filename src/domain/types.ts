/**
 * Domain model for the Phase 0 proof of concept.
 *
 * The logical identity of a book (Book) is separate from the physical identity of
 * its files (AudioFile). A book may have several files (chapters); a file is
 * recognised across devices by its content fingerprint, not by its local id.
 */

export type BookId = string;
export type AudioFileId = string;

export interface Book {
  readonly id: BookId;
  title: string;
  author: string | null;
  createdAt: number;
  updatedAt: number;
}

export type StorageBackend = 'opfs' | 'indexeddb';

export interface AudioFile {
  readonly id: AudioFileId;
  readonly bookId: BookId;
  /** Position of the file inside the book (chapter order), starting at 0. */
  readonly index: number;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  /** Content fingerprint used for deduplication (see infrastructure/fingerprint). */
  readonly fingerprint: string;
  readonly storage: StorageBackend;
  durationSec: number | null;
  createdAt: number;
}

export interface PlaybackState {
  readonly bookId: BookId;
  fileId: AudioFileId;
  positionSec: number;
  durationSec: number | null;
  playbackRate: number;
  completed: boolean;
  /** Local wall-clock time of the last update (ms). Not trusted for cross-device ordering. */
  updatedAt: number;
}
