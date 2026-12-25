import type { StoredRecord, SyncStore, SyncTransport } from '../../src/application/syncEngine';
import type { Hlc } from '../../src/domain/hlc';
import { recordId, type SyncRecord } from '../../src/domain/sync';
import type {
  AudioEngine,
  AudioEngineEvent,
  AudioEngineSnapshot,
  BookmarkRepository,
  Clock,
  CoverStore,
  FileStore,
  LibraryRepository,
  PlaybackRepository,
  TextRepository,
} from '../../src/domain/ports';
import type {
  AudioFile,
  Bookmark,
  ChapterLinks,
  Edition,
  PlaybackState,
  ReadingState,
  TextDocument,
  Work,
} from '../../src/domain/types';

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
  async updateWork(id: string, patch: Partial<Pick<Work, 'title' | 'author' | 'description' | 'coverId'>>) {
    const w = this.works.get(id);
    if (w) this.works.set(id, { ...w, ...patch, updatedAt: w.updatedAt + 1 });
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

export class InMemoryCoverStore implements CoverStore {
  readonly covers = new Map<string, Blob>();
  async put(id: string, blob: Blob) {
    this.covers.set(id, blob);
  }
  async get(id: string) {
    return this.covers.get(id) ?? null;
  }
  async remove(id: string) {
    this.covers.delete(id);
  }
}

export class InMemoryBookmarks implements BookmarkRepository {
  readonly items = new Map<string, Bookmark>();
  async listByEdition(editionId: string) {
    return [...this.items.values()].filter((b) => b.editionId === editionId);
  }
  async listAll() {
    return [...this.items.values()];
  }
  async save(b: Bookmark) {
    this.items.set(b.id, b);
  }
  async remove(id: string) {
    this.items.delete(id);
  }
}

export class FakeEngine implements AudioEngine {
  state: AudioEngineSnapshot = { playing: false, positionSec: 0, durationSec: null, playbackRate: 1 };
  loadedAt: number | null = null;
  private readonly listeners = new Map<AudioEngineEvent, Set<() => void>>();
  async load(_: Blob, start: number, rate: number) {
    this.loadedAt = start;
    this.state = { playing: false, positionSec: start, durationSec: 600, playbackRate: rate };
  }
  unload() {
    this.state = { playing: false, positionSec: 0, durationSec: null, playbackRate: 1 };
  }
  volume = 1;
  async play() {
    this.state.playing = true;
    this.emit('play');
  }
  pause() {
    this.state.playing = false;
    this.emit('pause');
  }
  seek(p: number) {
    this.state.positionSec = p;
    this.emit('seeked');
  }
  setVolume(v: number) {
    this.volume = v;
  }
  setPlaybackRate(r: number) {
    this.state.playbackRate = r;
  }
  snapshot() {
    return { ...this.state };
  }
  on(e: AudioEngineEvent, l: () => void) {
    if (!this.listeners.has(e)) this.listeners.set(e, new Set());
    this.listeners.get(e)!.add(l);
    return () => this.listeners.get(e)!.delete(l);
  }
  emit(e: AudioEngineEvent) {
    this.listeners.get(e)?.forEach((l) => l());
  }
}

export class InMemoryTexts implements TextRepository {
  readonly documents = new Map<string, TextDocument>();
  readonly readings = new Map<string, ReadingState>();
  readonly links = new Map<string, ChapterLinks>();
  constructor(private readonly library: InMemoryLibrary) {}
  async saveTextImport(work: Work | null, edition: Edition, document: TextDocument) {
    if (work) this.library.works.set(work.id, work);
    this.library.editions.set(edition.id, edition);
    this.documents.set(document.id, document);
  }
  async documentOf(editionId: string) {
    return [...this.documents.values()].find((d) => d.editionId === editionId);
  }
  async findDocumentByFingerprint(fp: string) {
    return [...this.documents.values()].find((d) => d.fingerprint === fp);
  }
  async getReading(editionId: string) {
    return this.readings.get(editionId);
  }
  async saveReading(state: ReadingState) {
    this.readings.set(state.editionId, state);
  }
  async getLinks(workId: string) {
    return this.links.get(workId);
  }
  async saveLinks(links: ChapterLinks) {
    this.links.set(links.workId, links);
  }
  async deleteTextEdition(edition: Edition) {
    for (const [id, d] of this.documents) if (d.editionId === edition.id) this.documents.delete(id);
    this.readings.delete(edition.id);
    this.links.delete(edition.workId);
    this.library.editions.delete(edition.id);
  }
}

export class MemorySyncServer implements SyncTransport {
  rows: (SyncRecord & { seq: number })[] = [];
  seq = 0;
  async push(records: SyncRecord[]) {
    for (const r of records) {
      const i = this.rows.findIndex((x) => x.kind === r.kind && x.key === r.key);
      if (i >= 0 && this.rows[i]!.hlc >= r.hlc) continue; // keep the higher HLC
      if (i >= 0) this.rows.splice(i, 1);
      this.rows.push({ ...r, seq: ++this.seq });
    }
  }
  async pull(cursor: string | null, limit: number) {
    const after = Number(cursor ?? 0);
    const page = this.rows
      .filter((r) => r.seq > after)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit);
    return {
      records: page.map(({ kind, key, hlc, deleted, data }) => ({ kind, key, hlc, deleted, data })),
      cursor: page.length ? String(page.at(-1)!.seq) : cursor,
    };
  }
}

export class MemorySyncStore implements SyncStore {
  clock: Hlc | null = null;
  records = new Map<string, StoredRecord>();
  cursor: string | null = null;
  async getClock() {
    return this.clock;
  }
  async saveClock(c: Hlc) {
    this.clock = c;
  }
  async get(id: string) {
    return this.records.get(id);
  }
  async put(rs: StoredRecord[]) {
    rs.forEach((r) => this.records.set(recordId(r), r));
  }
  async listUnpushed() {
    return [...this.records.values()].filter((r) => r.hlc > r.pushedHlc);
  }
  async listUnapplied() {
    return [...this.records.values()].filter((r) => !r.applied);
  }
  async getCursor() {
    return this.cursor;
  }
  async setCursor(c: string | null) {
    this.cursor = c;
  }
}
