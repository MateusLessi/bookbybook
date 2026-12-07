import type { LibraryRepository, PlaybackRepository } from '../../domain/ports';
import type {
  AudioFile,
  AudioFileId,
  Edition,
  EditionId,
  PlaybackState,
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

  async deleteWork(id: WorkId): Promise<void> {
    const { works, editions, audioFiles, playbackStates } = this.db;
    await this.db.transaction('rw', works, editions, audioFiles, playbackStates, async () => {
      const editionIds = await editions.where('workId').equals(id).primaryKeys();
      await audioFiles.where('editionId').anyOf(editionIds).delete();
      await playbackStates.bulkDelete(editionIds);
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
