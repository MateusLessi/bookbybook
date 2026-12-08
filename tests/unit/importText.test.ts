import { describe, expect, it } from 'vitest';
import {
  audioTargetForReading,
  loadChapterMap,
  readingTargetForAudio,
  saveOverride,
} from '../../src/application/chapterLinks';
import { importTextEdition, type ImportTextDeps } from '../../src/application/importText';
import { ReadingTracker } from '../../src/application/reading';
import { DomainError } from '../../src/domain/errors';
import type { AudioFile } from '../../src/domain/types';
import {
  FakeClock,
  InMemoryCoverStore,
  InMemoryFileStore,
  InMemoryLibrary,
  InMemoryTexts,
} from '../support/fakes';

function deps() {
  const library = new InMemoryLibrary();
  let n = 0;
  return {
    files: new InMemoryFileStore(),
    library,
    texts: new InMemoryTexts(library),
    covers: new InMemoryCoverStore(),
    clock: new FakeClock(),
    newId: () => `id${String(++n)}`,
    fingerprint: async (b: Blob) => `fp-${String(b.size)}-${await b.text()}`,
  } satisfies ImportTextDeps & Record<string, unknown>;
}
const txt = (body = 'Capítulo 1\n\nOlá', name = 'Autor - Livro.txt') =>
  new File([body], name, { type: 'text/plain' });
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

describe('importTextEdition', () => {
  it('creates a work with a text edition, using metadata when available', async () => {
    const d = deps();
    const { work, edition, document } = await importTextEdition(txt(), d, {
      readMeta: async () => ({
        title: 'Do arquivo',
        author: null,
        cover: { data: PNG, mimeType: 'image/png' },
      }),
    });
    expect(work).toMatchObject({ title: 'Do arquivo', author: 'Autor' });
    expect(work.coverId).not.toBeNull();
    expect(edition.kind).toBe('text');
    expect(document).toMatchObject({
      format: 'txt',
      mimeType: 'text/plain',
      originalName: 'Autor - Livro.txt',
    });
    expect(d.files.blobs.has(document.id)).toBe(true);
  });

  it('rejects unknown formats, duplicates and DRM files', async () => {
    const d = deps();
    await expect(importTextEdition(new File(['x'], 'a.doc'), d)).rejects.toMatchObject({
      code: 'unsupported-text',
    });
    await importTextEdition(txt(), d);
    await expect(importTextEdition(txt(undefined, 'copia.txt'), d)).rejects.toMatchObject({
      code: 'duplicate',
    });
    await expect(
      importTextEdition(txt('outro'), d, {
        readMeta: async () => {
          throw new DomainError('drm-protected', 'drm');
        },
      }),
    ).rejects.toMatchObject({ code: 'drm-protected' });
    expect(d.files.blobs.size).toBe(1);
  });

  it('attaches to an existing work and replaces its previous text', async () => {
    const d = deps();
    const first = await importTextEdition(txt('v1'), d);
    const second = await importTextEdition(txt('v2', 'nova.txt'), d, { workId: first.work.id });
    expect(second.work.id).toBe(first.work.id);
    expect(d.texts.documents.size).toBe(1);
    expect(d.files.blobs.has(first.document.id)).toBe(false);
    expect([...d.library.editions.values()].filter((e) => e.kind === 'text')).toHaveLength(1);
  });

  it('rolls back the stored bytes when saving fails', async () => {
    const d = deps();
    d.texts.saveTextImport = async () => {
      throw new Error('disk');
    };
    await expect(importTextEdition(txt(), d)).rejects.toThrow('disk');
    expect(d.files.blobs.size).toBe(0);
  });
});

describe('chapter links', () => {
  const toc = [
    { title: 'Capa', section: 0 },
    { title: 'Capítulo 1', section: 1 },
    { title: 'Capítulo 2', section: 3 },
  ];
  async function setup(names: string[], durationSec: number | null = 100) {
    const d = deps();
    const audioFiles: AudioFile[] = names.map((n, index) => ({
      id: `a${String(index)}`,
      editionId: 'ea',
      index,
      originalName: `${n}.mp3`,
      mimeType: 'audio/mpeg',
      sizeBytes: 1,
      fingerprint: n,
      storage: 'indexeddb',
      durationSec,
      createdAt: 0,
    }));
    await d.library.saveImport(
      { id: 'w', title: 'L', author: null, description: null, coverId: null, createdAt: 0, updatedAt: 0 },
      { id: 'ea', workId: 'w', kind: 'audio', createdAt: 0 },
      audioFiles,
    );
    return d;
  }

  it('maps chapters automatically, saves corrections and switches both ways', async () => {
    const d = await setup(['Cap 1', 'Cap 2']);
    let map = await loadChapterMap('w', toc, d);
    expect(map?.mapping).toEqual([1, 2]);
    expect(readingTargetForAudio(map!, toc, 4, 1, 0.9)).toEqual({
      section: 3,
      offset: 0,
      approximate: false,
    });
    expect(audioTargetForReading(map!, toc, { section: 2, offset: 0.5 }, 0.6)).toMatchObject({
      file: { id: 'a0' },
      positionSec: 0,
    });

    map = await saveOverride('w', map!, 0, 0, d);
    expect(map.mapping).toEqual([0, 2]);
    expect((await loadChapterMap('w', toc, d))?.overrides).toEqual({ 0: 0 });
    // Choosing the suggestion again removes the override.
    map = await saveOverride('w', map, 0, 1, d);
    expect(map.overrides).toEqual({});
  });

  it('uses the book fraction when the audiobook is a single file', async () => {
    const d = await setup(['Livro inteiro'], 1000);
    const map = (await loadChapterMap('w', toc, d))!;
    expect(audioTargetForReading(map, toc, { section: 2, offset: 0 }, 0.5)).toMatchObject({
      positionSec: 500,
      approximate: true,
    });
    expect(readingTargetForAudio(map, toc, 4, 0, 0.5)).toEqual({ section: 2, offset: 0, approximate: true });
  });
});

describe('ReadingTracker', () => {
  it('saves at most every interval, with a trailing save, and on flush', async () => {
    const d = deps();
    const tracker = new ReadingTracker(d.texts, d.clock, 'e', 4, 2000);
    tracker.update({ section: 1, offset: 0.5 });
    await Promise.resolve();
    expect(d.texts.readings.get('e')).toMatchObject({
      location: { section: 1, offset: 0.5 },
      fraction: 0.375,
    });
    d.clock.advance(500);
    tracker.update({ section: 2, offset: 0 });
    expect(d.texts.readings.get('e')?.location.section).toBe(1);
    await tracker.flush();
    expect(d.texts.readings.get('e')?.location.section).toBe(2);
  });
});
