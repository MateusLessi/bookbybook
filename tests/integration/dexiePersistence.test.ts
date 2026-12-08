import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BookByBookDatabase } from '../../src/infrastructure/db/database';
import {
  DexieLibraryRepository,
  DexiePlaybackRepository,
  DexieTextRepository,
} from '../../src/infrastructure/db/dexieRepositories';
import { DexieSettingsRepository } from '../../src/infrastructure/db/dexieSettingsRepository';
import { IndexedDbFileStore } from '../../src/infrastructure/storage/indexedDbFileStore';
import type { AudioFile, Edition, PlaybackState, Work } from '../../src/domain/types';

let db: BookByBookDatabase;
let n = 0;
afterEach(async () => {
  db.close();
  await BookByBookDatabase.delete(db.name);
});

function open() {
  db = new BookByBookDatabase(`persist-${++n}`);
  return db;
}

const work: Work = {
  id: 'w1',
  title: 'T',
  author: null,
  description: null,
  coverId: null,
  createdAt: 1,
  updatedAt: 1,
};
const edition: Edition = { id: 'e1', workId: 'w1', kind: 'audio', createdAt: 1 };
const file = (id: string, index: number, fingerprint: string, editionId = 'e1'): AudioFile => ({
  id,
  editionId,
  index,
  originalName: `${id}.mp3`,
  mimeType: 'audio/mpeg',
  sizeBytes: 3,
  fingerprint,
  storage: 'indexeddb',
  durationSec: null,
  createdAt: 1,
});
const progress = (editionId: string, positionSec: number): PlaybackState => ({
  editionId,
  fileId: 'f1',
  positionSec,
  durationSec: 3600,
  playbackRate: 1.25,
  completed: false,
  updatedAt: 42,
});

describe('Dexie persistence (IndexedDB)', () => {
  it('stores a work with its edition and ordered files; finds by fingerprint', async () => {
    const lib = new DexieLibraryRepository(open());
    await lib.saveImport(work, edition, [file('f2', 1, 'h2'), file('f1', 0, 'h1')]);
    expect(await lib.editionsOf('w1')).toEqual([edition]);
    expect((await lib.filesOf('e1')).map((f) => f.id)).toEqual(['f1', 'f2']);
    expect((await lib.findFileByFingerprint('h2'))?.id).toBe('f2');
  });

  it('enforces unique fingerprints and rolls back the whole import', async () => {
    const lib = new DexieLibraryRepository(open());
    await lib.saveImport(work, edition, [file('f1', 0, 'same')]);
    const w2 = { ...work, id: 'w2' };
    const e2 = { ...edition, id: 'e2', workId: 'w2' };
    await expect(lib.saveImport(w2, e2, [file('f9', 0, 'same', 'e2')])).rejects.toThrow();
    expect(await lib.getWork('w2')).toBeUndefined();
    expect(await lib.editionsOf('w2')).toEqual([]);
  });

  it('persists playback progress across database reopen (simulated app restart)', async () => {
    const first = open();
    await new DexiePlaybackRepository(first).save(progress('e1', 1234.5));
    first.close();
    db = new BookByBookDatabase(first.name);
    expect(await new DexiePlaybackRepository(db).get('e1')).toMatchObject({
      positionSec: 1234.5,
      playbackRate: 1.25,
    });
  });

  it('stores audio as Blob (not Base64) in the fallback file store', async () => {
    const store = new IndexedDbFileStore(open());
    await store.put('f1', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }));
    const out = await store.get('f1');
    expect(out).toBeInstanceOf(Blob);
    expect(new Uint8Array(await out!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    await store.remove('f1');
    expect(await store.get('f1')).toBeNull();
  });

  it('deleting a work removes its editions, file metadata and progress', async () => {
    const d = open();
    const lib = new DexieLibraryRepository(d);
    await lib.saveImport(work, edition, [file('f1', 0, 'h1')]);
    await new DexiePlaybackRepository(d).save(progress('e1', 1));
    await lib.deleteWork('w1');
    expect(await lib.getWork('w1')).toBeUndefined();
    expect(await lib.editionsOf('w1')).toEqual([]);
    expect(await lib.filesOf('e1')).toEqual([]);
    expect(await new DexiePlaybackRepository(d).get('e1')).toBeUndefined();
  });

  it('stores a text edition with reading position and links, and deletes them with the work', async () => {
    const d = open();
    const lib = new DexieLibraryRepository(d);
    const texts = new DexieTextRepository(d);
    await lib.saveImport(work, edition, [file('f1', 0, 'h1')]);
    const textEdition: Edition = { id: 'e2', workId: 'w1', kind: 'text', createdAt: 1 };
    await texts.saveTextImport(null, textEdition, {
      id: 'd1',
      editionId: 'e2',
      format: 'epub',
      originalName: 'l.epub',
      mimeType: 'application/epub+zip',
      sizeBytes: 3,
      fingerprint: 't1',
      storage: 'indexeddb',
      createdAt: 1,
    });
    await texts.saveReading({
      editionId: 'e2',
      location: { section: 2, offset: 0.4 },
      fraction: 0.5,
      updatedAt: 2,
    });
    await texts.saveLinks({ workId: 'w1', overrides: { 0: 1 }, updatedAt: 2 });
    expect((await lib.editionsOf('w1')).map((e) => e.kind).sort()).toEqual(['audio', 'text']);
    expect(await texts.findDocumentByFingerprint('t1')).toMatchObject({ id: 'd1' });
    expect((await texts.getReading('e2'))?.location).toEqual({ section: 2, offset: 0.4 });

    await lib.deleteWork('w1');
    expect(await texts.documentOf('e2')).toBeUndefined();
    expect(await texts.getReading('e2')).toBeUndefined();
    expect(await texts.getLinks('w1')).toBeUndefined();
  });

  it('round-trips settings', async () => {
    const repo = new DexieSettingsRepository(open());
    await repo.save({ theme: 'dark', skipBackSec: 10 });
    expect(await repo.load()).toEqual({ theme: 'dark', skipBackSec: 10 });
  });
});
