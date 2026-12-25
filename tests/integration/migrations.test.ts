import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { BookByBookDatabase } from '../../src/infrastructure/db/database';

/** Recreates the exact v1 schema shipped in Phase 0 and fills it like a real user would have. */
async function seedV1(name: string) {
  const v1 = new Dexie(name);
  v1.version(1).stores({
    books: 'id, title, updatedAt',
    audioFiles: 'id, bookId, &fingerprint, [bookId+index]',
    playback: 'bookId, updatedAt',
    blobs: 'id',
  });
  await v1.table('books').bulkAdd([
    { id: 'b1', title: 'Dom Casmurro', author: 'Machado de Assis', createdAt: 10, updatedAt: 20 },
    { id: 'b2', title: 'Sem progresso', author: null, createdAt: 30, updatedAt: 30 },
  ]);
  await v1.table('audioFiles').bulkAdd([
    {
      id: 'f1',
      bookId: 'b1',
      index: 0,
      originalName: 'a.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: 3,
      fingerprint: 'h1',
      storage: 'opfs',
      durationSec: 600,
      createdAt: 10,
    },
    {
      id: 'f2',
      bookId: 'b2',
      index: 0,
      originalName: 'b.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: 4,
      fingerprint: 'h2',
      storage: 'indexeddb',
      durationSec: null,
      createdAt: 30,
    },
  ]);
  await v1.table('playback').add({
    bookId: 'b1',
    fileId: 'f1',
    positionSec: 321,
    durationSec: 600,
    playbackRate: 1.5,
    completed: false,
    updatedAt: 99,
  });
  await v1.table('blobs').add({ id: 'f2', blob: new Blob([new Uint8Array([1, 2, 3, 4])]) });
  v1.close();
}

describe('database migration v1 → latest (Book → Work + audio Edition, then new tables)', () => {
  it('keeps every book, file, progress and blob', async () => {
    const name = 'migration-v1-v3';
    await seedV1(name);

    const db = new BookByBookDatabase(name);
    await db.open();
    expect(db.verno).toBe(5);

    const works = await db.works.orderBy('id').toArray();
    expect(works).toEqual([
      {
        id: 'b1',
        title: 'Dom Casmurro',
        author: 'Machado de Assis',
        description: null,
        coverId: null,
        createdAt: 10,
        updatedAt: 20,
      },
      {
        id: 'b2',
        title: 'Sem progresso',
        author: null,
        description: null,
        coverId: null,
        createdAt: 30,
        updatedAt: 30,
      },
    ]);

    const e1 = await db.editions.where('workId').equals('b1').first();
    expect(e1).toMatchObject({ workId: 'b1', kind: 'audio', createdAt: 10 });

    const f1 = await db.audioFiles.get('f1');
    expect(f1).toMatchObject({ editionId: e1!.id, durationSec: 600, storage: 'opfs' });
    expect(f1).not.toHaveProperty('bookId');

    expect(await db.playbackStates.get(e1!.id)).toMatchObject({
      positionSec: 321,
      playbackRate: 1.5,
      fileId: 'f1',
    });
    expect(await db.playbackStates.count()).toBe(1);

    const blob = await db.blobs.get('f2');
    expect(blob?.blob.size).toBe(4);

    // Old tables are gone.
    expect(db.tables.map((t) => t.name).sort()).toEqual([
      'audioFiles',
      'blobs',
      'bookmarks',
      'chapterLinks',
      'covers',
      'documents',
      'editions',
      'playbackStates',
      'readingStates',
      'settings',
      'syncMeta',
      'syncRecords',
      'works',
    ]);
    db.close();
    await Dexie.delete(name);
  });

  it('opens an empty database directly at the latest version', async () => {
    const db = new BookByBookDatabase('fresh-v2');
    await db.open();
    expect(db.verno).toBe(5);
    expect(await db.works.count()).toBe(0);
    db.close();
    await Dexie.delete('fresh-v2');
  });
});

describe('database migration v2 → latest (v3 covers/bookmarks, v4 text editions, v5 sync)', () => {
  it('adds coverId to existing works and creates empty covers/bookmarks tables', async () => {
    const name = 'migration-v2-v3';
    const v2 = new Dexie(name);
    v2.version(2).stores({
      works: 'id, title, updatedAt',
      editions: 'id, workId, [workId+kind]',
      audioFiles: 'id, editionId, &fingerprint, [editionId+index]',
      playbackStates: 'editionId, updatedAt',
      blobs: 'id',
      settings: 'key',
    });
    await v2
      .table('works')
      .add({ id: 'w1', title: 'Livro', author: null, description: 'd', createdAt: 1, updatedAt: 2 });
    v2.close();

    const db = new BookByBookDatabase(name);
    await db.open();
    expect(db.verno).toBe(5);
    expect(await db.works.get('w1')).toEqual({
      id: 'w1',
      title: 'Livro',
      author: null,
      description: 'd',
      coverId: null,
      createdAt: 1,
      updatedAt: 2,
    });
    expect(await db.covers.count()).toBe(0);
    expect(await db.bookmarks.count()).toBe(0);
    expect(await db.documents.count()).toBe(0);
    expect(await db.readingStates.count()).toBe(0);
    db.close();
    await Dexie.delete(name);
  });
});
