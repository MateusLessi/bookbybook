import { describe, expect, it } from 'vitest';
import { addBookmark, listBookmarkViews, updateBookmark } from '../../src/application/bookmarks';
import {
  bookmarksToMarkdown,
  escapeMarkdown,
  searchBookmarks,
  type BookmarkView,
} from '../../src/domain/bookmarks';
import type { AudioFile, Bookmark } from '../../src/domain/types';
import { FakeClock, InMemoryBookmarks, InMemoryLibrary } from '../support/fakes';

const bm = (over: Partial<Bookmark>): Bookmark => ({
  id: 'b',
  workId: 'w1',
  editionId: 'e1',
  fileId: 'f1',
  positionSec: 0,
  title: '',
  note: '',
  createdAt: 0,
  updatedAt: 0,
  ...over,
});
const view = (over: Partial<Bookmark>, ctx: Partial<BookmarkView> = {}): BookmarkView => ({
  bookmark: bm(over),
  workTitle: 'Dom Casmurro',
  workAuthor: 'Machado de Assis',
  chapterIndex: 0,
  chapterCount: 1,
  ...ctx,
});

const labels = {
  heading: 'Marcadores',
  exportedAt: 'Exportado em 08/12/2026',
  chapter: (n: number) => `Cap. ${String(n)}`,
  by: (a: string) => `por ${a}`,
};

describe('searchBookmarks', () => {
  const views = [
    view({ id: '1', title: 'Olhos de ressaca', note: 'Capitu' }),
    view({ id: '2', title: 'Outro', note: 'nada' }, { workTitle: 'Memórias Póstumas', workAuthor: null }),
  ];
  it('ignores case and accents and needs every word', () => {
    expect(searchBookmarks(views, 'CAPITU olhos').map((v) => v.bookmark.id)).toEqual(['1']);
    expect(searchBookmarks(views, 'memorias postumas').map((v) => v.bookmark.id)).toEqual(['2']);
    expect(searchBookmarks(views, 'machado').map((v) => v.bookmark.id)).toEqual(['1']);
    expect(searchBookmarks(views, '   ')).toHaveLength(2);
    expect(searchBookmarks(views, 'inexistente')).toEqual([]);
  });
});

describe('bookmarksToMarkdown', () => {
  it('groups by book in reading order and escapes user text', () => {
    const md = bookmarksToMarkdown(
      [
        view({ id: 'b', positionSec: 754, title: 'Segundo' }, { chapterIndex: 1, chapterCount: 3 }),
        view(
          { id: 'a', positionSec: 5, title: '*Primeiro* [link](x)', note: 'linha 1\nlinha 2' },
          {
            chapterIndex: 0,
            chapterCount: 3,
          },
        ),
        view({ id: 'c', workId: 'w2', positionSec: 3725 }, { workTitle: 'A # B', workAuthor: null }),
      ],
      labels,
    );
    expect(md).toBe(
      [
        '# Marcadores',
        '',
        '_Exportado em 08/12/2026_',
        '',
        '## A \\# B',
        '',
        '- **1:02:05**',
        '',
        '## Dom Casmurro',
        '',
        '_por Machado de Assis_',
        '',
        '- **Cap. 1 · 0:05** \\*Primeiro\\* \\[link\\](x)',
        '  > linha 1',
        '  > linha 2',
        '- **Cap. 2 · 12:34** Segundo',
        '',
      ].join('\n'),
    );
  });

  it('escapes HTML-ish characters', () => {
    expect(escapeMarkdown('<script>')).toBe('\\<script\\>');
  });
});

describe('bookmark use cases', () => {
  async function setup() {
    const library = new InMemoryLibrary();
    const files: AudioFile[] = ['f1', 'f2'].map((id, index) => ({
      id,
      editionId: 'e1',
      index,
      originalName: `${id}.mp3`,
      mimeType: 'audio/mpeg',
      sizeBytes: 1,
      fingerprint: id,
      storage: 'indexeddb',
      durationSec: 100,
      createdAt: 0,
    }));
    await library.saveImport(
      {
        id: 'w1',
        title: 'Livro',
        author: null,
        description: null,
        coverId: null,
        createdAt: 0,
        updatedAt: 0,
      },
      { id: 'e1', workId: 'w1', kind: 'audio', createdAt: 0 },
      files,
    );
    let n = 0;
    return {
      library,
      bookmarks: new InMemoryBookmarks(),
      clock: new FakeClock(),
      newId: () => `b${String(++n)}`,
    };
  }

  it('adds, edits and lists bookmarks with chapter context, skipping orphans', async () => {
    const d = await setup();
    const a = await addBookmark(
      { workId: 'w1', editionId: 'e1', fileId: 'f2', positionSec: 12.345, title: '  Fala   do Bento ' },
      d,
    );
    expect(a).toMatchObject({ positionSec: 12.3, title: 'Fala do Bento', note: '' });
    await addBookmark({ workId: 'w1', editionId: 'e1', fileId: 'f1', positionSec: 50 }, d);
    await addBookmark({ workId: 'gone', editionId: 'x', fileId: 'y', positionSec: 1 }, d);

    d.clock.advance(1000);
    const edited = await updateBookmark(a, { title: 'Novo', note: ' nota ' }, d);
    expect(edited).toMatchObject({ title: 'Novo', note: 'nota', updatedAt: a.updatedAt + 1000 });

    const views = await listBookmarkViews(d);
    expect(views.map((v) => [v.bookmark.fileId, v.chapterIndex, v.chapterCount])).toEqual([
      ['f1', 0, 2],
      ['f2', 1, 2],
    ]);
    expect(await listBookmarkViews(d, 'e1')).toHaveLength(2);
  });
});
