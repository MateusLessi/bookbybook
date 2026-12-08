import { describe, expect, it } from 'vitest';
import { deleteWork, editWork, filterLibrary, listLibrary, sortLibrary } from '../../src/application/library';
import type { LibraryItem } from '../../src/domain/types';
import {
  InMemoryCoverStore,
  InMemoryFileStore,
  InMemoryLibrary,
  InMemoryPlaybackRepository,
  InMemoryTexts,
} from '../support/fakes';

const item = (
  id: string,
  title: string,
  author: string | null,
  opts: { created?: number; played?: number; pos?: number } = {},
): LibraryItem => ({
  work: { id, title, author, description: null, coverId: null, createdAt: opts.created ?? 0, updatedAt: 0 },
  audioEdition: { id: `e-${id}`, workId: id, kind: 'audio', createdAt: 0 },
  progress:
    opts.played === undefined
      ? null
      : {
          editionId: `e-${id}`,
          fileId: 'f',
          positionSec: opts.pos ?? 0,
          durationSec: 100,
          playbackRate: 1,
          completed: false,
          updatedAt: opts.played,
        },
  totalSizeBytes: 0,
  chapterCount: 1,
  currentChapter: 0,
  fraction: opts.played === undefined ? 0 : (opts.pos ?? 0) / 100,
  totalDurationSec: 100,
  textEdition: null,
  textFormat: null,
  reading: null,
});

const items = [
  item('a', 'Ébano', 'Zé', { created: 1 }),
  item('b', 'abacaxi', null, { created: 2, played: 50, pos: 90 }),
  item('c', 'Capítulo 10', 'Ana', { created: 3, played: 10, pos: 20 }),
  item('d', 'Capítulo 2', 'bia', { created: 4 }),
];
const ids = (list: LibraryItem[]) => list.map((i) => i.work.id);

describe('sortLibrary', () => {
  it('recent: last played or imported first', () => {
    expect(ids(sortLibrary(items, 'recent', 'pt-BR'))).toEqual(['b', 'c', 'd', 'a']);
  });
  it('title: locale-aware, accent-insensitive and numeric', () => {
    expect(ids(sortLibrary(items, 'title', 'pt-BR'))).toEqual(['b', 'd', 'c', 'a']);
  });
  it('author: unknown authors last', () => {
    expect(ids(sortLibrary(items, 'author', 'pt-BR'))).toEqual(['c', 'd', 'a', 'b']);
  });
  it('progress: most advanced first', () => {
    expect(ids(sortLibrary(items, 'progress', 'pt-BR')).slice(0, 2)).toEqual(['b', 'c']);
  });
});

describe('filterLibrary', () => {
  it('matches title or author ignoring case and accents', () => {
    expect(ids(filterLibrary(items, 'ebano'))).toEqual(['a']);
    expect(ids(filterLibrary(items, 'ANA'))).toEqual(['c']);
    expect(ids(filterLibrary(items, '  '))).toHaveLength(4);
  });
});

describe('listLibrary / deleteWork', () => {
  it('joins works with audio edition, progress and size; delete removes bytes and metadata', async () => {
    const library = new InMemoryLibrary();
    const texts = new InMemoryTexts(library);
    const playback = new InMemoryPlaybackRepository();
    const store = new InMemoryFileStore();
    await library.saveImport(
      { id: 'w', title: 'T', author: null, description: null, coverId: null, createdAt: 0, updatedAt: 0 },
      { id: 'e', workId: 'w', kind: 'audio', createdAt: 0 },
      [
        {
          id: 'f',
          editionId: 'e',
          index: 0,
          originalName: 'f.mp3',
          mimeType: 'audio/mpeg',
          sizeBytes: 7,
          fingerprint: 'h',
          storage: 'indexeddb',
          durationSec: 10,
          createdAt: 0,
        },
      ],
    );
    await store.put('f', new Blob(['1234567']));
    await playback.save({
      editionId: 'e',
      fileId: 'f',
      positionSec: 5,
      durationSec: 10,
      playbackRate: 1,
      completed: false,
      updatedAt: 1,
    });

    const [listed] = await listLibrary({ library, playback, texts });
    expect(listed).toMatchObject({
      totalSizeBytes: 7,
      progress: { positionSec: 5 },
      audioEdition: { id: 'e' },
    });

    await deleteWork('w', {
      library,
      playback,
      texts,
      fileStoreFor: () => store,
      covers: new InMemoryCoverStore(),
    });
    expect(store.blobs.size).toBe(0);
    expect(await listLibrary({ library, playback, texts })).toEqual([]);
  });
});

describe('editWork', () => {
  const PNG = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])]);
  async function setup(coverId: string | null = null) {
    const library = new InMemoryLibrary();
    const covers = new InMemoryCoverStore();
    if (coverId) await covers.put(coverId, PNG);
    await library.saveImport(
      { id: 'w', title: 'Old', author: 'A', description: null, coverId, createdAt: 0, updatedAt: 0 },
      { id: 'e', workId: 'w', kind: 'audio', createdAt: 0 },
      [],
    );
    let n = 0;
    return { library, covers, newId: () => `c${String(++n)}` };
  }

  it('trims fields and turns empty author/description into null', async () => {
    const d = await setup();
    await editWork('w', { title: '  Novo   título ', author: '  ', description: ' Sobre \n o livro ' }, d);
    expect(d.library.works.get('w')).toMatchObject({
      title: 'Novo título',
      author: null,
      description: 'Sobre \n o livro',
      coverId: null,
    });
  });

  it('rejects an empty title', async () => {
    const d = await setup();
    await expect(editWork('w', { title: '   ', author: '', description: '' }, d)).rejects.toMatchObject({
      code: 'invalid-title',
    });
    expect(d.library.works.get('w')?.title).toBe('Old');
  });

  it('replaces the cover and removes the old image', async () => {
    const d = await setup('old');
    await editWork('w', { title: 'T', author: '', description: '', cover: PNG }, d);
    expect(d.library.works.get('w')?.coverId).toBe('c1');
    expect([...d.covers.covers.keys()]).toEqual(['c1']);
    expect(d.covers.covers.get('c1')?.type).toBe('image/png');
  });

  it('keeps the cover when none is given and removes it on null', async () => {
    const d = await setup('old');
    await editWork('w', { title: 'T', author: '', description: '' }, d);
    expect(d.library.works.get('w')?.coverId).toBe('old');
    await editWork('w', { title: 'T', author: '', description: '', cover: null }, d);
    expect(d.library.works.get('w')?.coverId).toBeNull();
    expect(d.covers.covers.size).toBe(0);
  });

  it('refuses images that are not JPEG/PNG/WebP by content', async () => {
    const d = await setup('old');
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/png' });
    await expect(
      editWork('w', { title: 'T', author: '', description: '', cover: svg }, d),
    ).rejects.toMatchObject({ code: 'unsupported-image' });
    expect(d.library.works.get('w')?.coverId).toBe('old');
    expect([...d.covers.covers.keys()]).toEqual(['old']);
  });
});
