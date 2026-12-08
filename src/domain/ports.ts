import type {
  AudioFile,
  AudioFileId,
  Bookmark,
  BookmarkId,
  ChapterLinks,
  Edition,
  EditionId,
  PlaybackState,
  ReadingState,
  StorageBackend,
  TextDocument,
  Work,
  WorkId,
} from './types';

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
  listWorks(): Promise<Work[]>;
  getWork(id: WorkId): Promise<Work | undefined>;
  editionsOf(workId: WorkId): Promise<Edition[]>;
  filesOf(editionId: EditionId): Promise<AudioFile[]>;
  findFileByFingerprint(fingerprint: string): Promise<AudioFile | undefined>;
  /** Atomically stores a new work with its audio edition and files. */
  saveImport(work: Work, edition: Edition, files: AudioFile[]): Promise<void>;
  updateFileDuration(id: AudioFileId, durationSec: number): Promise<void>;
  updateWork(
    id: WorkId,
    patch: Partial<Pick<Work, 'title' | 'author' | 'description' | 'coverId'>>,
  ): Promise<void>;
  /** Deletes the work, its editions, file metadata and progress. */
  deleteWork(id: WorkId): Promise<void>;
}

export interface PlaybackRepository {
  get(editionId: EditionId): Promise<PlaybackState | undefined>;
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

export type AudioEngineEvent =
  'timeupdate' | 'play' | 'pause' | 'seeked' | 'ratechange' | 'loadedmetadata' | 'ended' | 'error';

/** Abstraction over the platform player (HTMLMediaElement today, native later). */
export interface AudioEngine {
  load(source: Blob, startAtSec: number, playbackRate: number): Promise<void>;
  unload(): void;
  play(): Promise<void>;
  pause(): void;
  seek(positionSec: number): void;
  setPlaybackRate(rate: number): void;
  /** 0–1. Best effort: iOS ignores programmatic volume (hardware buttons only). */
  setVolume(volume: number): void;
  snapshot(): AudioEngineSnapshot;
  on(event: AudioEngineEvent, listener: () => void): () => void;
}

export interface SettingsRepository {
  load(): Promise<Partial<Record<string, unknown>>>;
  save(values: Record<string, unknown>): Promise<void>;
}

/** Cover images (small Blobs) by id. */
export interface CoverStore {
  put(id: string, image: Blob): Promise<void>;
  get(id: string): Promise<Blob | null>;
  remove(id: string): Promise<void>;
}

export interface BookmarkRepository {
  listByEdition(editionId: EditionId): Promise<Bookmark[]>;
  listAll(): Promise<Bookmark[]>;
  save(bookmark: Bookmark): Promise<void>;
  remove(id: BookmarkId): Promise<void>;
}

/** Text editions (EPUB/PDF/TXT): their document file, reading position and chapter links. */
export interface TextRepository {
  /** Saves a text edition atomically; `work` is null when attaching to an existing work. */
  saveTextImport(work: Work | null, edition: Edition, document: TextDocument): Promise<void>;
  documentOf(editionId: EditionId): Promise<TextDocument | undefined>;
  findDocumentByFingerprint(fingerprint: string): Promise<TextDocument | undefined>;
  getReading(editionId: EditionId): Promise<ReadingState | undefined>;
  saveReading(state: ReadingState): Promise<void>;
  getLinks(workId: WorkId): Promise<ChapterLinks | undefined>;
  saveLinks(links: ChapterLinks): Promise<void>;
  /** Removes a text edition with its document record, reading state and links. */
  deleteTextEdition(edition: Edition): Promise<void>;
}
