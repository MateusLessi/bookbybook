import { describe, expect, it } from 'vitest';
import { deleteWork, filterLibrary, listLibrary, sortLibrary } from '../../src/application/library';
import type { LibraryItem } from '../../src/domain/types';
import { InMemoryFileStore, InMemoryLibrary, InMemoryPlaybackRepository } from '../support/fakes';

const item = (
  id: string,
  title: string,
  author: string | null,
  opts: { created?: number; played?: number; pos?: number } = {},
): LibraryItem => ({
  work: { id, title, author, description: null, createdAt: opts.created ?? 0, updatedAt: 0 },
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
    const playback = new InMemoryPlaybackRepository();
    const store = new InMemoryFileStore();
    await library.saveImport(
      { id: 'w', title: 'T', author: null, description: null, createdAt: 0, updatedAt: 0 },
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

    const [listed] = await listLibrary({ library, playback });
    expect(listed).toMatchObject({
      totalSizeBytes: 7,
      progress: { positionSec: 5 },
      audioEdition: { id: 'e' },
    });

    await deleteWork('w', { library, playback, fileStoreFor: () => store });
    expect(store.blobs.size).toBe(0);
    expect(await listLibrary({ library, playback })).toEqual([]);
  });
});
