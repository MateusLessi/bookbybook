/**
 * Domain model.
 *
 * A Work is the logical book ("Dom Casmurro"). It has one or more Editions:
 * an audio edition (the audiobook files) and, from Phase 3.5, a text edition
 * (EPUB/PDF/TXT). Each edition has its own files and its own position
 * (see ADR 0005). Files are recognised across devices by their content
 * fingerprint, never by their local id or name.
 */

export type WorkId = string;
export type EditionId = string;
export type AudioFileId = string;

export interface Work {
  readonly id: WorkId;
  title: string;
  author: string | null;
  description: string | null;
  /** Id of the cover image in the cover store, or null for the generated cover. */
  coverId: string | null;
  createdAt: number;
  updatedAt: number;
}

export type EditionKind = 'audio' | 'text';

export interface Edition {
  readonly id: EditionId;
  readonly workId: WorkId;
  readonly kind: EditionKind;
  createdAt: number;
}

export type StorageBackend = 'opfs' | 'indexeddb';

export interface AudioFile {
  readonly id: AudioFileId;
  readonly editionId: EditionId;
  /** Position of the file inside the edition (chapter order), starting at 0. */
  readonly index: number;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  /** Content fingerprint used for deduplication (see infrastructure/storage/fingerprint). */
  readonly fingerprint: string;
  readonly storage: StorageBackend;
  durationSec: number | null;
  createdAt: number;
}

export interface PlaybackState {
  readonly editionId: EditionId;
  fileId: AudioFileId;
  positionSec: number;
  durationSec: number | null;
  playbackRate: number;
  completed: boolean;
  /** Local wall-clock time of the last update (ms). Not trusted for cross-device ordering. */
  updatedAt: number;
}

/** A work as shown in the library: its audio edition and current progress. */
export interface LibraryItem {
  work: Work;
  audioEdition: Edition | null;
  progress: PlaybackState | null;
  totalSizeBytes: number;
  chapterCount: number;
  /** Index of the chapter where the listener stopped (0 when not started). */
  currentChapter: number;
  /** Fraction (0..1) of the whole book, across chapters. */
  fraction: number;
  /** Sum of chapter durations, or null while some are unknown. */
  totalDurationSec: number | null;
}

export type BookmarkId = string;

/** A bookmark at a point of an edition; with a note it is an annotation. */
export interface Bookmark {
  readonly id: BookmarkId;
  readonly workId: WorkId;
  readonly editionId: EditionId;
  readonly fileId: AudioFileId;
  readonly positionSec: number;
  title: string;
  note: string;
  createdAt: number;
  updatedAt: number;
}
