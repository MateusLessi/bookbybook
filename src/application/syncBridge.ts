import type { SyncBridge } from './syncEngine';
import type {
  BookmarkRepository,
  Clock,
  LibraryRepository,
  PlaybackRepository,
  TextRepository,
} from '../domain/ports';
import {
  parseBookmark,
  parsePlayback,
  parseReading,
  parseWork,
  type BookmarkData,
  type PlaybackData,
  type ReadingData,
  type SyncKind,
  type SyncRecord,
  type WorkData,
} from '../domain/sync';
import type { Edition, PlaybackState, Work } from '../domain/types';

export interface BridgeDeps {
  library: LibraryRepository;
  playback: PlaybackRepository;
  texts: TextRepository;
  bookmarks: BookmarkRepository;
  clock: Clock;
  /**
   * Called before applying another device's progress for the book that is
   * open in the player. Return false to keep the local position (the UI
   * may then offer to jump).
   */
  beforePlaybackApply?: (editionId: string, remote: PlaybackState) => boolean;
  /** Same for the reading position of a text open in the reader. */
  beforeReadingApply?: (editionId: string) => boolean;
}

/** A record that exists locally, with the time of its last change. */
export interface ExistingRecord {
  kind: SyncKind;
  key: string;
  changedAt: number;
}

/**
 * Maps local data to sync records and back. Books are identified across
 * devices by file fingerprints: a work's key is the fingerprint of its first
 * audio file (or of its text file when it has no audio).
 */
export class LocalSyncBridge implements SyncBridge {
  constructor(private readonly deps: BridgeDeps) {}

  /** Sync key of a work, or null when it has no files. */
  async workKey(workId: string): Promise<string | null> {
    const editions = await this.deps.library.editionsOf(workId);
    const audio = editions.find((e) => e.kind === 'audio');
    if (audio) return (await this.deps.library.filesOf(audio.id))[0]?.fingerprint ?? null;
    const text = editions.find((e) => e.kind === 'text');
    return text ? ((await this.deps.texts.documentOf(text.id))?.fingerprint ?? null) : null;
  }

  async playbackKey(editionId: string): Promise<string | null> {
    return (await this.deps.library.filesOf(editionId))[0]?.fingerprint ?? null;
  }

  /**
   * Everything worth syncing that this device already has, for the first sync
   * after signing in. Unedited books (title from tags) are left out.
   */
  async existing(): Promise<ExistingRecord[]> {
    const out: ExistingRecord[] = [];
    for (const work of await this.deps.library.listWorks()) {
      const key = await this.workKey(work.id);
      if (key && work.updatedAt > work.createdAt) out.push({ kind: 'work', key, changedAt: work.updatedAt });
      for (const edition of await this.deps.library.editionsOf(work.id)) {
        if (edition.kind === 'audio') {
          const state = await this.deps.playback.get(edition.id);
          const pkey = await this.playbackKey(edition.id);
          if (state && pkey) out.push({ kind: 'playback', key: pkey, changedAt: state.updatedAt });
        } else {
          const doc = await this.deps.texts.documentOf(edition.id);
          const reading = await this.deps.texts.getReading(edition.id);
          if (doc && reading)
            out.push({ kind: 'reading', key: doc.fingerprint, changedAt: reading.updatedAt });
        }
      }
    }
    for (const b of await this.deps.bookmarks.listAll()) {
      out.push({ kind: 'bookmark', key: b.id, changedAt: b.updatedAt });
    }
    return out;
  }

  /** Work (and its audio edition, if any) for a work key. */
  private async findWork(key: string): Promise<{ work: Work; audio: Edition | undefined } | null> {
    const file = await this.deps.library.findFileByFingerprint(key);
    let workId: string | undefined;
    if (file?.index === 0) {
      workId = (await this.editionById(file.editionId))?.workId;
    } else {
      const doc = await this.deps.texts.findDocumentByFingerprint(key);
      if (doc) workId = (await this.editionById(doc.editionId))?.workId;
    }
    const work = workId ? await this.deps.library.getWork(workId) : undefined;
    if (!work) return null;
    const audio = (await this.deps.library.editionsOf(work.id)).find((e) => e.kind === 'audio');
    return { work, audio };
  }

  private async editionById(editionId: string): Promise<Edition | undefined> {
    for (const work of await this.deps.library.listWorks()) {
      const found = (await this.deps.library.editionsOf(work.id)).find((e) => e.id === editionId);
      if (found) return found;
    }
    return undefined;
  }

  async snapshot(kind: SyncKind, key: string): Promise<unknown> {
    switch (kind) {
      case 'work': {
        const found = await this.findWork(key);
        if (!found) return undefined;
        const { title, author, description } = found.work;
        return { title, author, description } satisfies WorkData;
      }
      case 'playback': {
        const found = await this.findWork(key);
        if (!found?.audio) return undefined;
        const state = await this.deps.playback.get(found.audio.id);
        if (!state) return undefined;
        const files = await this.deps.library.filesOf(found.audio.id);
        const file = files.find((f) => f.id === state.fileId);
        if (!file) return undefined;
        return {
          file: file.fingerprint,
          positionSec: state.positionSec,
          playbackRate: state.playbackRate,
          completed: state.completed,
        } satisfies PlaybackData;
      }
      case 'reading': {
        const doc = await this.deps.texts.findDocumentByFingerprint(key);
        const state = doc ? await this.deps.texts.getReading(doc.editionId) : undefined;
        if (!state) return undefined;
        return { ...state.location, fraction: state.fraction } satisfies ReadingData;
      }
      case 'bookmark': {
        const bookmark = (await this.deps.bookmarks.listAll()).find((b) => b.id === key);
        if (!bookmark) return null; // deleted here: delete everywhere
        const work = await this.workKey(bookmark.workId);
        const file = (await this.deps.library.filesOf(bookmark.editionId)).find(
          (f) => f.id === bookmark.fileId,
        );
        if (!work || !file) return undefined;
        return {
          work,
          file: file.fingerprint,
          positionSec: bookmark.positionSec,
          title: bookmark.title,
          note: bookmark.note,
          createdAt: bookmark.createdAt,
        } satisfies BookmarkData;
      }
    }
  }

  async apply(record: SyncRecord): Promise<'applied' | 'missing'> {
    const now = this.deps.clock.now();
    switch (record.kind) {
      case 'work': {
        const data = parseWork(record.data);
        if (!data || record.deleted) return 'applied'; // books are never deleted remotely
        const found = await this.findWork(record.key);
        if (!found) return 'missing';
        await this.deps.library.updateWork(found.work.id, data);
        return 'applied';
      }
      case 'playback': {
        const data = parsePlayback(record.data);
        if (!data || record.deleted) return 'applied';
        const found = await this.findWork(record.key);
        if (!found?.audio) return 'missing';
        const file = (await this.deps.library.filesOf(found.audio.id)).find(
          (f) => f.fingerprint === data.file,
        );
        if (!file) return 'missing';
        const state: PlaybackState = {
          editionId: found.audio.id,
          fileId: file.id,
          positionSec: data.positionSec,
          durationSec: file.durationSec,
          playbackRate: data.playbackRate,
          completed: data.completed,
          updatedAt: now,
        };
        if (this.deps.beforePlaybackApply?.(found.audio.id, state) === false) return 'applied';
        await this.deps.playback.save(state);
        return 'applied';
      }
      case 'reading': {
        const data = parseReading(record.data);
        if (!data || record.deleted) return 'applied';
        const doc = await this.deps.texts.findDocumentByFingerprint(record.key);
        if (!doc) return 'missing';
        if (this.deps.beforeReadingApply?.(doc.editionId) === false) return 'applied';
        await this.deps.texts.saveReading({
          editionId: doc.editionId,
          location: { section: data.section, offset: data.offset },
          fraction: data.fraction,
          updatedAt: now,
        });
        return 'applied';
      }
      case 'bookmark': {
        if (record.deleted) {
          await this.deps.bookmarks.remove(record.key);
          return 'applied';
        }
        const data = parseBookmark(record.data);
        if (!data) return 'applied';
        const found = await this.findWork(data.work);
        if (!found?.audio) return 'missing';
        const file = (await this.deps.library.filesOf(found.audio.id)).find(
          (f) => f.fingerprint === data.file,
        );
        if (!file) return 'missing';
        await this.deps.bookmarks.save({
          id: record.key,
          workId: found.work.id,
          editionId: found.audio.id,
          fileId: file.id,
          positionSec: data.positionSec,
          title: data.title,
          note: data.note,
          createdAt: data.createdAt,
          updatedAt: now,
        });
        return 'applied';
      }
    }
  }
}
