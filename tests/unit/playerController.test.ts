import { describe, expect, it } from 'vitest';
import { PlayerController } from '../../src/application/playerController';
import type { AudioEngine, AudioEngineEvent, AudioEngineSnapshot } from '../../src/domain/ports';
import type { Edition } from '../../src/domain/types';
import { FakeClock, InMemoryFileStore, InMemoryLibrary, InMemoryPlaybackRepository } from '../support/fakes';

class FakeEngine implements AudioEngine {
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
  async play() {
    this.state.playing = true;
  }
  pause() {
    this.state.playing = false;
    this.emit('pause');
  }
  seek(p: number) {
    this.state.positionSec = p;
    this.emit('seeked');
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

async function setup(withBytes = true, chapters = 1) {
  const engine = new FakeEngine();
  const library = new InMemoryLibrary();
  const playback = new InMemoryPlaybackRepository();
  const store = new InMemoryFileStore();
  const edition: Edition = { id: 'e', workId: 'w', kind: 'audio', createdAt: 0 };
  const files = Array.from({ length: chapters }, (_, i) => ({
    id: i === 0 ? 'f' : `f${String(i)}`,
    editionId: 'e',
    index: i,
    originalName: `cap ${String(i + 1)}.mp3`,
    mimeType: 'audio/mpeg',
    sizeBytes: 3,
    fingerprint: `h${String(i)}`,
    storage: 'indexeddb' as const,
    durationSec: null,
    createdAt: 0,
  }));
  await library.saveImport(
    { id: 'w', title: 'T', author: null, description: null, coverId: null, createdAt: 0, updatedAt: 0 },
    edition,
    files,
  );
  if (withBytes) for (const f of files) await store.put(f.id, new Blob(['abc']));
  const changes: number[] = [];
  const controller = new PlayerController(
    { engine, library, playback, fileStoreFor: () => store, clock: new FakeClock() },
    { onChapterChange: (i) => changes.push(i) },
  );
  return { engine, library, playback, store, edition, controller, changes };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('PlayerController', () => {
  it('resumes 2 s before the saved position, with the saved speed', async () => {
    const { engine, playback, edition, controller } = await setup();
    await playback.save({
      editionId: 'e',
      fileId: 'f',
      positionSec: 100,
      durationSec: 600,
      playbackRate: 1.5,
      completed: false,
      updatedAt: 0,
    });
    await controller.open(edition, { autoplay: true, defaultRate: 1 });
    expect(engine.loadedAt).toBe(98);
    expect(engine.state).toMatchObject({ playing: true, playbackRate: 1.5 });
  });

  it('uses the default speed for a book never played and records its duration', async () => {
    const { engine, library, edition, controller } = await setup();
    await controller.open(edition, { autoplay: false, defaultRate: 1.25 });
    expect(engine.state.playbackRate).toBe(1.25);
    expect((await library.filesOf('e'))[0]?.durationSec).toBe(600);
  });

  it('saves on seek (user rewinding on purpose is respected)', async () => {
    const { engine, playback, edition, controller } = await setup();
    await controller.open(edition, { autoplay: true, defaultRate: 1 });
    engine.seek(300);
    await flush();
    engine.seek(120);
    await flush();
    expect((await playback.get('e'))?.positionSec).toBe(120);
  });

  it('reports a missing file instead of playing silence', async () => {
    const { edition, controller } = await setup(false);
    await expect(controller.open(edition, { autoplay: true, defaultRate: 1 })).rejects.toMatchObject({
      code: 'file-missing',
    });
  });

  it('close() saves the last position before unloading', async () => {
    const { engine, playback, edition, controller } = await setup();
    await controller.open(edition, { autoplay: true, defaultRate: 1 });
    engine.state.positionSec = 250;
    await controller.close();
    expect((await playback.get('e'))?.positionSec).toBe(250);
    expect(controller.currentEdition).toBeNull();
  });

  describe('chapters', () => {
    it('resumes at the saved chapter', async () => {
      const { playback, edition, controller, changes } = await setup(true, 3);
      await playback.save({
        editionId: 'e',
        fileId: 'f2',
        positionSec: 50,
        durationSec: 600,
        playbackRate: 1,
        completed: false,
        updatedAt: 0,
      });
      await controller.open(edition, { autoplay: false, defaultRate: 1 });
      expect(controller.currentChapterIndex).toBe(2);
      expect(changes).toEqual([2]);
    });

    it('continues with the next chapter when one ends, and does not mark the book completed', async () => {
      const { engine, playback, edition, controller } = await setup(true, 2);
      await controller.open(edition, { autoplay: true, defaultRate: 1 });
      engine.state.positionSec = 600;
      engine.emit('ended');
      await flush();
      await flush();
      expect(controller.currentChapterIndex).toBe(1);
      expect(engine.state.playing).toBe(true);
      const saved = await playback.get('e');
      expect(saved?.completed).toBe(false);
    });

    it('marks the book completed only at the end of the last chapter', async () => {
      const { engine, playback, edition, controller } = await setup(true, 2);
      await controller.open(edition, { autoplay: true, defaultRate: 1 });
      await controller.next();
      engine.state.positionSec = 600;
      engine.emit('ended');
      await flush();
      expect((await playback.get('e'))?.completed).toBe(true);
    });

    it('previous restarts the chapter after 3 s, otherwise goes to the previous chapter', async () => {
      const { engine, edition, controller } = await setup(true, 2);
      await controller.open(edition, { autoplay: true, defaultRate: 1 });
      await controller.next();
      engine.state.positionSec = 30;
      await controller.previous();
      expect(controller.currentChapterIndex).toBe(1);
      expect(engine.state.positionSec).toBe(0);
      await controller.previous();
      expect(controller.currentChapterIndex).toBe(0);
    });

    it('keeps the playback speed when changing chapters', async () => {
      const { engine, edition, controller } = await setup(true, 2);
      await controller.open(edition, { autoplay: true, defaultRate: 1.75 });
      await controller.goToChapter(1);
      expect(engine.state.playbackRate).toBe(1.75);
    });

    it('jumps to a bookmark in another chapter or seeks within the current one', async () => {
      const { engine, edition, controller } = await setup(true, 3);
      await controller.open(edition, { autoplay: false, defaultRate: 1 });
      await controller.jumpTo('f2', 42, { autoplay: true });
      expect(controller.currentChapterIndex).toBe(2);
      expect(engine.loadedAt).toBe(42);
      expect(engine.state.playing).toBe(true);
      await controller.jumpTo('f2', 7);
      expect(controller.currentChapterIndex).toBe(2);
      expect(engine.state.positionSec).toBe(7);
      await controller.jumpTo('missing', 1);
      expect(controller.currentChapterIndex).toBe(2);
    });
  });
});
