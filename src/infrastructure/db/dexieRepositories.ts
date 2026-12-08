import type {
  BookmarkRepository,
  CoverStore,
  LibraryRepository,
  PlaybackRepository,
  TextRepository,
} from '../../domain/ports';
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
  TextDocument,
  Work,
  WorkId,
} from '../../domain/types';
import type { BookByBookDatabase } from './database';

export class DexieLibraryRepository implements LibraryRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  listWorks(): Promise<Work[]> {
    return this.db.works.orderBy('updatedAt').reverse().toArray();
  }

  getWork(id: WorkId): Promise<Work | undefined> {
    return this.db.works.get(id);
  }

  editionsOf(workId: WorkId): Promise<Edition[]> {
    return this.db.editions.where('workId').equals(workId).toArray();
  }

  filesOf(editionId: EditionId): Promise<AudioFile[]> {
    return this.db.audioFiles
      .where('[editionId+index]')
      .between([editionId, 0], [editionId, Infinity])
      .toArray();
  }

  findFileByFingerprint(fingerprint: string): Promise<AudioFile | undefined> {
    return this.db.audioFiles.where('fingerprint').equals(fingerprint).first();
  }

  async saveImport(work: Work, edition: Edition, files: AudioFile[]): Promise<void> {
    await this.db.transaction('rw', this.db.works, this.db.editions, this.db.audioFiles, async () => {
      await this.db.works.put(work);
      await this.db.editions.put(edition);
      await this.db.audioFiles.bulkPut(files);
    });
  }

  async updateFileDuration(id: AudioFileId, durationSec: number): Promise<void> {
    await this.db.audioFiles.update(id, { durationSec });
  }

  async updateWork(
    id: WorkId,
    patch: Partial<Pick<Work, 'title' | 'author' | 'description' | 'coverId'>>,
  ): Promise<void> {
    await this.db.works.update(id, { ...patch, updatedAt: Date.now() });
  }

  async deleteWork(id: WorkId): Promise<void> {
    const { works, editions, audioFiles, playbackStates, bookmarks, documents, readingStates, chapterLinks } =
      this.db;
    const tables = [
      works,
      editions,
      audioFiles,
      playbackStates,
      bookmarks,
      documents,
      readingStates,
      chapterLinks,
    ];
    await this.db.transaction('rw', tables, async () => {
      await bookmarks.where('workId').equals(id).delete();
      await chapterLinks.delete(id);
      const editionIds = await editions.where('workId').equals(id).primaryKeys();
      await audioFiles.where('editionId').anyOf(editionIds).delete();
      await documents.where('editionId').anyOf(editionIds).delete();
      await playbackStates.bulkDelete(editionIds);
      await readingStates.bulkDelete(editionIds);
      await editions.bulkDelete(editionIds);
      await works.delete(id);
    });
  }
}

export class DexiePlaybackRepository implements PlaybackRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  get(editionId: EditionId): Promise<PlaybackState | undefined> {
    return this.db.playbackStates.get(editionId);
  }

  async save(state: PlaybackState): Promise<void> {
    await this.db.playbackStates.put(state);
  }
}

export class DexieCoverStore implements CoverStore {
  constructor(private readonly db: BookByBookDatabase) {}

  async put(id: string, image: Blob): Promise<void> {
    await this.db.covers.put({ id, blob: image });
  }

  async get(id: string): Promise<Blob | null> {
    return (await this.db.covers.get(id))?.blob ?? null;
  }

  async remove(id: string): Promise<void> {
    await this.db.covers.delete(id);
  }
}

export class DexieBookmarkRepository implements BookmarkRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  listByEdition(editionId: EditionId): Promise<Bookmark[]> {
    return this.db.bookmarks.where('editionId').equals(editionId).toArray();
  }

  listAll(): Promise<Bookmark[]> {
    return this.db.bookmarks.orderBy('updatedAt').reverse().toArray();
  }

  async save(bookmark: Bookmark): Promise<void> {
    await this.db.bookmarks.put(bookmark);
  }

  async remove(id: BookmarkId): Promise<void> {
    await this.db.bookmarks.delete(id);
  }
}

export class DexieTextRepository implements TextRepository {
  constructor(private readonly db: BookByBookDatabase) {}

  async saveTextImport(work: Work | null, edition: Edition, document: TextDocument): Promise<void> {
    const { works, editions, documents } = this.db;
    await this.db.transaction('rw', [works, editions, documents], async () => {
      if (work) await works.put(work);
      await editions.put(edition);
      await documents.put(document);
    });
  }

  documentOf(editionId: EditionId): Promise<TextDocument | undefined> {
    return this.db.documents.where('editionId').equals(editionId).first();
  }

  findDocumentByFingerprint(fingerprint: string): Promise<TextDocument | undefined> {
    return this.db.documents.where('fingerprint').equals(fingerprint).first();
  }

  getReading(editionId: EditionId): Promise<ReadingState | undefined> {
    return this.db.readingStates.get(editionId);
  }

  async saveReading(state: ReadingState): Promise<void> {
    await this.db.readingStates.put(state);
  }

  getLinks(workId: WorkId): Promise<ChapterLinks | undefined> {
    return this.db.chapterLinks.get(workId);
  }

  async saveLinks(links: ChapterLinks): Promise<void> {
    await this.db.chapterLinks.put(links);
  }

  async deleteTextEdition(edition: Edition): Promise<void> {
    const { editions, documents, readingStates, chapterLinks } = this.db;
    await this.db.transaction('rw', [editions, documents, readingStates, chapterLinks], async () => {
      await documents.where('editionId').equals(edition.id).delete();
      await readingStates.delete(edition.id);
      await chapterLinks.delete(edition.workId);
      await editions.delete(edition.id);
    });
  }
}
