import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { bookInfoFromTags, EMPTY_TAGS } from '../../src/domain/tags';
import { sniffImage } from '../../src/domain/image';
import { readId3 } from '../../src/infrastructure/metadata/id3';
import { readTags } from '../../src/infrastructure/metadata/readTags';

const fixture = async (name: string) => new Blob([await readFile(`tests/fixtures/${name}`)]);

/** Builds an ID3v2.3 tag by hand (sizes as plain big-endian for frames, synchsafe for the header). */
function id3v23(frames: [string, Uint8Array][]): Uint8Array<ArrayBuffer> {
  const body = frames.flatMap(([id, data]) => [
    ...bytes(id),
    (data.length >>> 24) & 0xff,
    (data.length >>> 16) & 0xff,
    (data.length >>> 8) & 0xff,
    data.length & 0xff,
    0,
    0,
    ...data,
  ]);
  const n = body.length;
  return Uint8Array.from([
    0x49,
    0x44,
    0x33,
    3,
    0,
    0,
    (n >> 21) & 0x7f,
    (n >> 14) & 0x7f,
    (n >> 7) & 0x7f,
    n & 0x7f,
    ...body,
  ]);
}
/** ASCII/Latin-1 test strings only: one byte per char. */
const bytes = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const latin1 = (s: string) => Uint8Array.from([0, ...bytes(s)]);
const utf16 = (s: string) => {
  const out = [1, 0xff, 0xfe];
  for (const c of s) out.push(c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8);
  return Uint8Array.from(out);
};
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const apic = (type: number, data: Uint8Array, mime = 'image/png') =>
  Uint8Array.from([0, ...bytes(mime), 0, type, 0, ...data]);

describe('readTags on real ffmpeg output', () => {
  it.each(['tagged-id3v23.mp3', 'tagged-id3v24.mp3'])('reads text and cover from %s', async (name) => {
    const tags = await readTags(await fixture(name));
    expect(tags).toMatchObject({
      artist: 'Narradora Sintética',
      albumArtist: 'Autora Sintética',
    });
    expect(tags.title).toMatch(/Capítulo Um$/);
    expect(tags.album).toMatch(/Livro Com Capa$/);
    expect(tags.cover?.mimeType).toBe('image/png');
    const png = new Uint8Array(await readFile('tests/fixtures/cover-64.png'));
    expect(tags.cover?.data).toEqual(png);
  });

  it('reads iTunes atoms and cover from an M4B', async () => {
    const tags = await readTags(await fixture('tagged.m4b'));
    expect(tags).toMatchObject({
      title: 'M4B Capítulo Um',
      artist: 'Narradora Sintética',
      albumArtist: 'Autora Sintética',
      album: 'M4B Livro Com Capa',
    });
    expect(tags.cover?.mimeType).toBe('image/png');
  });

  it('returns empty tags for files without metadata or unknown formats', async () => {
    expect(await readTags(new Blob([new Uint8Array(64)]))).toEqual(EMPTY_TAGS);
    expect(await readTags(new Blob(['not audio at all']))).toEqual(EMPTY_TAGS);
  });
});

describe('readId3 edge cases', () => {
  it('decodes UTF-16 text and prefers the front cover over other pictures', async () => {
    const other = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9]);
    const tag = id3v23([
      ['TIT2', utf16('Ação')],
      ['TALB', latin1('Álbum')],
      ['APIC', apic(0, other, 'image/jpeg')],
      ['APIC', apic(3, PNG)],
    ]);
    const tags = await readId3(new Blob([tag]));
    expect(tags.title).toBe('Ação');
    expect(tags.album).toBe('Álbum');
    expect(tags.cover).toEqual({ data: PNG, mimeType: 'image/png' });
  });

  it('ignores pictures that are not JPEG/PNG/WebP whatever the declared type', async () => {
    const svg = new TextEncoder().encode('<svg onload="alert(1)"/>');
    const tags = await readId3(new Blob([id3v23([['APIC', apic(3, svg, 'image/png')]])]));
    expect(tags.cover).toBeNull();
  });

  it('stops safely at a frame whose size runs past the tag', async () => {
    const tag = id3v23([['TIT2', latin1('Ok')]]);
    const broken = Uint8Array.from([
      ...tag.subarray(0, 10),
      ...tag.subarray(10, 14),
      0x7f,
      0xff,
      0xff,
      0xff,
      0,
      0,
    ]);
    broken[9] = broken.length - 10;
    await expect(readId3(new Blob([broken]))).resolves.toMatchObject({ title: null });
  });

  it('sniffs images by content', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff]))).toBe('image/jpeg');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBP'))).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBeNull();
  });
});

describe('bookInfoFromTags', () => {
  const tags = {
    ...EMPTY_TAGS,
    title: 'Cap 1',
    album: ' Dom   Casmurro ',
    artist: 'Narrador',
    albumArtist: 'Machado',
  };
  it('uses the album as title for several files and the title for one', () => {
    expect(bookInfoFromTags(tags, 3)).toEqual({ title: 'Dom Casmurro', author: 'Machado' });
    expect(bookInfoFromTags(tags, 1)).toEqual({ title: 'Cap 1', author: 'Machado' });
  });
  it('falls back to album and artist', () => {
    expect(bookInfoFromTags({ ...tags, title: null, albumArtist: null }, 1)).toEqual({
      title: 'Dom Casmurro',
      author: 'Narrador',
    });
    expect(bookInfoFromTags(EMPTY_TAGS, 2)).toEqual({ title: null, author: null });
  });
});
