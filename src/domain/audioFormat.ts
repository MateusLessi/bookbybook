/**
 * Detects supported audio containers from the first bytes of a file ("magic
 * numbers"). File extensions and the browser-provided MIME type are not trusted
 * on their own: both are user-controlled and often empty on mobile.
 */
export type AudioFormat = 'mp3' | 'mp4-audio';

export const SNIFF_BYTES = 12;

export function detectAudioFormat(header: Uint8Array): AudioFormat | null {
  if (header.length >= 3 && header[0] === 0x49 && header[1] === 0x44 && header[2] === 0x33) {
    return 'mp3'; // "ID3" tag at the start of an MP3
  }
  if (header.length >= 2 && header[0] === 0xff && ((header[1] ?? 0) & 0xe0) === 0xe0) {
    return 'mp3'; // MPEG audio frame sync (11 bits set)
  }
  if (
    header.length >= 8 &&
    header[4] === 0x66 && // f
    header[5] === 0x74 && // t
    header[6] === 0x79 && // y
    header[7] === 0x70 // p
  ) {
    return 'mp4-audio'; // ISO BMFF: M4A / M4B
  }
  return null;
}

export function mimeTypeFor(format: AudioFormat): string {
  return format === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
}

/** "Some Author - The Title.mp3" -> { title: "The Title", author: "Some Author" } */
export function titleFromFileName(fileName: string): { title: string; author: string | null } {
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_]+/g, ' ')
    .trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { author: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  }
  return { title: base || 'Sem título', author: null };
}
