/** Metadata embedded in an audio file (ID3 for MP3, iTunes-style atoms for M4A/M4B). */
export interface AudioTags {
  title: string | null;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  cover: { data: Uint8Array; mimeType: string } | null;
}

export const EMPTY_TAGS: AudioTags = {
  title: null,
  artist: null,
  albumArtist: null,
  album: null,
  cover: null,
};

/**
 * Chooses the book title and author from tags.
 * - Several files (chapters): each file's title is a chapter name, so the album is the book.
 * - One file: the title tag is usually the book; the album is a fallback.
 * Author: album artist (the book's author) beats track artist (often the narrator).
 */
export function bookInfoFromTags(
  tags: AudioTags,
  fileCount: number,
): { title: string | null; author: string | null } {
  const title = fileCount > 1 ? tags.album : (tags.title ?? tags.album);
  return { title: clean(title), author: clean(tags.albumArtist ?? tags.artist) };
}

function clean(value: string | null): string | null {
  const v = value?.replace(/\s+/g, ' ').trim();
  return v ? v.slice(0, 300) : null;
}
