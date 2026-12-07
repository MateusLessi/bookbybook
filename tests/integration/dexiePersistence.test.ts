import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BookByBookDatabase } from '../../src/infrastructure/db/database';
import { DexieLibraryRepository, DexiePlaybackRepository } from '../../src/infrastructure/db/dexieRepositories';
import { IndexedDbFileStore } from '../../src/infrastructure/storage/indexedDbFileStore';
import type { AudioFile, Book } from '../../src/domain/types';

let db: BookByBookDatabase;
let n = 0;
afterEach(async () => {
  db.close();
  await BookByBookDatabase.delete(db.name);
});

function open() {
  db = new BookByBookDatabase(`test-${++n}`);
  return db;
}

const book: Book = { id: 'b1', title: 'T', author: null, createdAt: 1, updatedAt: 1 };
const file = (id: string, index: number, fingerprint: string): AudioFile => ({
  id, bookId: 'b1', index, originalName: `${id}.mp3`, mimeType: 'audio/mpeg', sizeBytes: 3,
  fingerprint, storage: 'indexeddb', durationSec: null, createdAt: 1,
});

describe('Dexie persistence (IndexedDB)', () => {
  it('stores a book with ordered files and finds by fingerprint', async () => {
    const lib = new DexieLibraryRepository(open());
    await lib.saveBookWithFiles(book, [file('f2', 1, 'h2'), file('f1', 0, 'h1')]);
    expect((await lib.filesOf('b1')).map((f) => f.id)).toEqual(['f1', 'f2']);
    expect((await lib.findFileByFingerprint('h2'))?.id).toBe('f2');
  });

  it('enforces unique fingerprints at the database level', async () => {
    const lib = new DexieLibraryRepository(open());
    await lib.saveBookWithFiles(book, [file('f1', 0, 'same')]);
    await expect(lib.saveBookWithFiles({ ...book, id: 'b2' }, [{ ...file('f9', 0, 'same'), bookId: 'b2' }])).rejects.toThrow();
    // The failed transaction must not leave a half-written book behind.
    expect(await lib.getBook('b2')).toBeUndefined();
  });

  it('persists playback progress across database reopen (simulated app restart)', async () => {
    const first = open();
    await new DexiePlaybackRepository(first).save({
      bookId: 'b1', fileId: 'f1', positionSec: 1234.5, durationSec: 3600, playbackRate: 1.25, completed: false, updatedAt: 42,
    });
    first.close();
    const reopened = new BookByBookDatabase(first.name);
    db = reopened;
    expect(await new DexiePlaybackRepository(reopened).get('b1')).toMatchObject({ positionSec: 1234.5, playbackRate: 1.25 });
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

  it('deleting a book removes its files metadata and progress', async () => {
    const d = open();
    const lib = new DexieLibraryRepository(d);
    await lib.saveBookWithFiles(book, [file('f1', 0, 'h1')]);
    await new DexiePlaybackRepository(d).save({ bookId: 'b1', fileId: 'f1', positionSec: 1, durationSec: 3, playbackRate: 1, completed: false, updatedAt: 1 });
    await lib.deleteBook('b1');
    expect(await lib.filesOf('b1')).toEqual([]);
    expect(await new DexiePlaybackRepository(d).get('b1')).toBeUndefined();
  });
});
