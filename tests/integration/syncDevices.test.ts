import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LocalSyncBridge } from '../../src/application/syncBridge';
import { SyncEngine } from '../../src/application/syncEngine';
import { withSyncMarks } from '../../src/application/syncMarks';
import type { AudioFile } from '../../src/domain/types';
import { BookByBookDatabase } from '../../src/infrastructure/db/database';
import {
  DexieBookmarkRepository,
  DexieLibraryRepository,
  DexiePlaybackRepository,
  DexieTextRepository,
} from '../../src/infrastructure/db/dexieRepositories';
import { DexieSyncStore } from '../../src/infrastructure/sync/dexieSyncStore';
import { FakeClock, MemorySyncServer } from '../support/fakes';

let n = 0;
/** One device: its own database, ids and clock; the same files (fingerprints) as the other device. */
async function device(name: string, time: number) {
  const db = new BookByBookDatabase(`sync-${name}-${String(++n)}`);
  const clock = new FakeClock(time);
  const base = {
    library: new DexieLibraryRepository(db),
    playback: new DexiePlaybackRepository(db),
    texts: new DexieTextRepository(db),
    bookmarks: new DexieBookmarkRepository(db),
  };
  const bridge = new LocalSyncBridge({ ...base, clock });
  const engine = new SyncEngine({ store: new DexieSyncStore(db), bridge, clock, nodeId: () => name });
  const marks: Promise<void>[] = [];
  const repos = withSyncMarks(base, bridge, (kind, key) => {
    marks.push(engine.markLocal(kind, key));
  });
  // Same book imported on both devices: different local ids, same fingerprints.
  const files: AudioFile[] = ['fp-cap1', 'fp-cap2'].map((fingerprint, index) => ({
    id: `${name}-file-${String(index)}`,
    editionId: `${name}-ed`,
    index,
    originalName: `cap${String(index + 1)}.mp3`,
    mimeType: 'audio/mpeg',
    sizeBytes: 1,
    fingerprint,
    storage: 'indexeddb',
    durationSec: 600,
    createdAt: 0,
  }));
  await base.library.saveImport(
    {
      id: `${name}-work`,
      title: 'Livro',
      author: null,
      description: null,
      coverId: null,
      createdAt: 0,
      updatedAt: 0,
    },
    { id: `${name}-ed`, workId: `${name}-work`, kind: 'audio', createdAt: 0 },
    files,
  );
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 0));
    await Promise.all(marks);
  };
  return { db, clock, repos, engine, settle, name, bridge };
}

describe('sync between two devices (IndexedDB on both sides)', () => {
  it('progress, edits and bookmarks made on the phone appear on the tablet', async () => {
    const server = new MemorySyncServer();
    const phone = await device('phone', 1_000_000);
    const tablet = await device('tablet', 1_000_000);

    await phone.repos.playback.save({
      editionId: 'phone-ed',
      fileId: 'phone-file-1',
      positionSec: 321,
      durationSec: 600,
      playbackRate: 1.5,
      completed: false,
      updatedAt: 1,
    });
    await phone.repos.library.updateWork('phone-work', { title: 'Dom Casmurro', author: 'Machado' });
    await phone.repos.bookmarks.save({
      id: 'bm-1',
      workId: 'phone-work',
      editionId: 'phone-ed',
      fileId: 'phone-file-1',
      positionSec: 300,
      title: 'Olhos de ressaca',
      note: 'nota',
      createdAt: 5,
      updatedAt: 5,
    });
    await phone.settle();
    expect(await phone.engine.sync(server)).toMatchObject({ pushed: 3 });
    expect(await tablet.engine.sync(server)).toMatchObject({ applied: 3 });

    // Mapped to the tablet's own ids through the fingerprints.
    expect(await tablet.repos.playback.get('tablet-ed')).toMatchObject({
      fileId: 'tablet-file-1',
      positionSec: 321,
      playbackRate: 1.5,
    });
    expect(await tablet.repos.library.getWork('tablet-work')).toMatchObject({
      title: 'Dom Casmurro',
      author: 'Machado',
    });
    expect(await tablet.repos.bookmarks.listAll()).toMatchObject([
      { id: 'bm-1', workId: 'tablet-work', fileId: 'tablet-file-1', title: 'Olhos de ressaca' },
    ]);

    // Applying remote data did not create changes to push back.
    expect(await tablet.engine.sync(server)).toMatchObject({ pushed: 0 });

    // Deleting the bookmark on the tablet removes it on the phone.
    await tablet.repos.bookmarks.remove('bm-1');
    await tablet.settle();
    await tablet.engine.sync(server);
    await phone.engine.sync(server);
    expect(await phone.repos.bookmarks.listAll()).toEqual([]);
  });

  it('deleting a book on one device does not delete it elsewhere', async () => {
    const server = new MemorySyncServer();
    const phone = await device('phone', 1_000_000);
    const tablet = await device('tablet', 1_000_000);
    await phone.repos.library.updateWork('phone-work', { title: 'Novo título' });
    await phone.settle();
    await phone.repos.library.deleteWork('phone-work');
    expect(await phone.engine.sync(server)).toMatchObject({ pushed: 0 });
    await tablet.engine.sync(server);
    expect(await tablet.repos.library.getWork('tablet-work')).toMatchObject({ title: 'Livro' });
  });

  it('signing in later uploads what the device already had, without beating newer progress', async () => {
    const server = new MemorySyncServer();
    const phone = await device('phone', 1_000_000);
    const tablet = await device('tablet', 1_000_000);
    const state = (ed: string, file: string, positionSec: number, updatedAt: number) => ({
      editionId: ed,
      fileId: file,
      positionSec,
      durationSec: 600,
      playbackRate: 1,
      completed: false,
      updatedAt,
    });
    // Saved before sync existed (written straight to the database).
    await phone.db.playbackStates.put(state('phone-ed', 'phone-file-0', 100, 500_000));
    await tablet.db.playbackStates.put(state('tablet-ed', 'tablet-file-1', 400, 900_000));
    for (const d of [phone, tablet]) {
      await d.engine.markExisting(await d.bridge.existing());
      await d.engine.sync(server);
    }
    await phone.engine.sync(server);
    expect(await phone.repos.playback.get('phone-ed')).toMatchObject({
      fileId: 'phone-file-1',
      positionSec: 400,
    });
    expect(await tablet.repos.playback.get('tablet-ed')).toMatchObject({ positionSec: 400 });
  });
});
