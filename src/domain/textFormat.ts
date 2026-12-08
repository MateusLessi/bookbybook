/**
 * Detects supported text (book) formats from content. Like audio, names and
 * MIME types are not trusted on their own; plain text has no magic number, so
 * TXT also needs a .txt name or text/plain type and must not look binary.
 */
export type TextFormat = 'epub' | 'pdf' | 'txt';

export const TEXT_SNIFF_BYTES = 4096;

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.subarray(from, to));

export function detectTextFormat(header: Uint8Array, name: string, declaredType = ''): TextFormat | null {
  if (ascii(header, 0, 5) === '%PDF-') return 'pdf';
  const zip = header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
  if (zip) {
    // The EPUB spec puts an uncompressed "mimetype" entry first; tolerate files that don't, by name.
    const spec = ascii(header, 30, 38) === 'mimetype' && ascii(header, 38, 58) === 'application/epub+zip';
    return spec || /\.epub$/i.test(name) ? 'epub' : null;
  }
  const looksText = /\.txt$/i.test(name) || declaredType.startsWith('text/plain');
  if (looksText && header.length > 0 && !header.includes(0)) return 'txt';
  return null;
}

export function mimeTypeForText(format: TextFormat): string {
  return format === 'epub' ? 'application/epub+zip' : format === 'pdf' ? 'application/pdf' : 'text/plain';
}
