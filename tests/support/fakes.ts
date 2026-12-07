import type { Clock, FileStore, LibraryRepository, PlaybackRepository } from '../../src/domain/ports';
import type { AudioFile, Edition, PlaybackState, Work } from '../../src/domain/types';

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
  readonly states = new Map<string, PlaybackState>();
  async get(editionId: string) {
    return this.states.get(editionId);
  }
  async save(state: PlaybackState) {
    this.saves.push(state);
    this.states.set(state.editionId, state);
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
  readonly works = new Map<string, Work>();
  readonly editions = new Map<string, Edition>();
  readonly files = new Map<string, AudioFile>();
  async listWorks() {
    return [...this.works.values()];
  }
  async getWork(id: string) {
    return this.works.get(id);
  }
  async editionsOf(workId: string) {
    return [...this.editions.values()].filter((e) => e.workId === workId);
  }
  async filesOf(editionId: string) {
    return [...this.files.values()]
      .filter((f) => f.editionId === editionId)
      .sort((a, b) => a.index - b.index);
  }
  async findFileByFingerprint(fp: string) {
    return [...this.files.values()].find((f) => f.fingerprint === fp);
  }
  async saveImport(work: Work, edition: Edition, files: AudioFile[]) {
    this.works.set(work.id, work);
    this.editions.set(edition.id, edition);
    files.forEach((f) => this.files.set(f.id, f));
  }
  async updateFileDuration(id: string, durationSec: number) {
    const f = this.files.get(id);
    if (f) f.durationSec = durationSec;
  }
  async deleteWork(id: string) {
    for (const e of await this.editionsOf(id)) {
      for (const f of await this.filesOf(e.id)) this.files.delete(f.id);
      this.editions.delete(e.id);
    }
    this.works.delete(id);
  }
}
