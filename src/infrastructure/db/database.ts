import Dexie, { type EntityTable, type Transaction } from 'dexie';
import type { StoredRecord } from '../../application/syncEngine';
import type {
  AudioFile,
  Bookmark,
  ChapterLinks,
  Edition,
  PlaybackState,
  ReadingState,
  TextDocument,
  Work,
} from '../../domain/types';

/** Raw audio bytes, used only when OPFS is unavailable (fallback backend). */
export interface StoredBlob {
  id: string;
  blob: Blob;
}

export interface StoredCover {
  id: string;
  blob: Blob;
}

export interface StoredSyncRecord extends StoredRecord {
  /** `${kind}:${key}` */
  id: string;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

/**
 * Local database. Rules for schema changes:
 * - never edit an existing version(); add a new one with an upgrade();
 * - every upgrade has an integration test (tests/integration/migrations.test.ts).
 */
export class BookByBookDatabase extends Dexie {
  works!: EntityTable<Work, 'id'>;
  editions!: EntityTable<Edition, 'id'>;
  audioFiles!: EntityTable<AudioFile, 'id'>;
  playbackStates!: EntityTable<PlaybackState, 'editionId'>;
  blobs!: EntityTable<StoredBlob, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;
  covers!: EntityTable<StoredCover, 'id'>;
  bookmarks!: EntityTable<Bookmark, 'id'>;
  documents!: EntityTable<TextDocument, 'id'>;
  readingStates!: EntityTable<ReadingState, 'editionId'>;
  chapterLinks!: EntityTable<ChapterLinks, 'workId'>;
  syncRecords!: EntityTable<StoredSyncRecord, 'id'>;
  syncMeta!: EntityTable<SettingRow, 'key'>;

  constructor(name = 'bookbybook') {
    super(name);

    // v1 — Phase 0 proof of concept: one "book" per file.
    this.version(1).stores({
      books: 'id, title, updatedAt',
      audioFiles: 'id, bookId, &fingerprint, [bookId+index]',
      playback: 'bookId, updatedAt',
      blobs: 'id',
    });

    // v2 — Work → Editions (ADR 0005). Progress moves to playbackStates, keyed by edition.
    this.version(2)
      .stores({
        books: null,
        playback: null,
        works: 'id, title, updatedAt',
        editions: 'id, workId, [workId+kind]',
        audioFiles: 'id, editionId, &fingerprint, [editionId+index]',
        playbackStates: 'editionId, updatedAt',
        blobs: 'id',
        settings: 'key',
      })
      .upgrade(migrateV1toV2);

    // v3 — covers and bookmarks/annotations (Phase 3). Works get coverId.
    this.version(3)
      .stores({
        covers: 'id',
        bookmarks: 'id, workId, editionId, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('works')
          .toCollection()
          .modify((work: Record<string, unknown>) => {
            work.coverId ??= null;
          });
      });

    // v4 — text editions (Phase 3.5): document files, reading positions, chapter links. New tables only.
    this.version(4).stores({
      documents: 'id, editionId, &fingerprint',
      readingStates: 'editionId, updatedAt',
      chapterLinks: 'workId',
    });

    // v5 — sync (Phase 4): last known state of each synced record, plus clock and cursor.
    this.version(5).stores({
      syncRecords: 'id',
      syncMeta: 'key',
    });
  }
}

interface V1Book {
  id: string;
  title: string;
  author: string | null;
  createdAt: number;
  updatedAt: number;
}
interface V1Playback extends Omit<PlaybackState, 'editionId'> {
  bookId: string;
}

/** Each v1 book becomes a Work (same id) with one audio Edition. */
export async function migrateV1toV2(tx: Transaction): Promise<void> {
  const books = await tx.table<V1Book, string>('books').toArray();
  const editionByBook = new Map<string, string>();
  for (const book of books) {
    const editionId = crypto.randomUUID();
    editionByBook.set(book.id, editionId);
    await tx.table<Work, string>('works').add({
      id: book.id,
      title: book.title,
      author: book.author,
      description: null,
      coverId: null,
      createdAt: book.createdAt,
      updatedAt: book.updatedAt,
    });
    await tx
      .table<Edition, string>('editions')
      .add({ id: editionId, workId: book.id, kind: 'audio', createdAt: book.createdAt });
  }
  await tx
    .table('audioFiles')
    .toCollection()
    .modify((file: Record<string, unknown>) => {
      file.editionId = editionByBook.get(file.bookId as string);
      delete file.bookId;
    });
  const oldProgress = await tx.table<V1Playback, string>('playback').toArray();
  for (const { bookId, ...rest } of oldProgress) {
    const editionId = editionByBook.get(bookId);
    if (editionId) await tx.table<PlaybackState, string>('playbackStates').add({ ...rest, editionId });
  }
}
