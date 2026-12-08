import { sniffImage } from '../../domain/image';
import { EMPTY_TAGS, type AudioTags } from '../../domain/tags';

/** Largest tag we read (covers can be big; anything larger is ignored). */
const MAX_TAG_BYTES = 16 * 1024 * 1024;

/**
 * Minimal ID3v2.3/2.4 reader: TIT2, TPE1, TPE2, TALB and APIC (front cover
 * preferred). Reads only the tag at the start of the file, never the audio.
 * Untrusted input: every length is bounds-checked; malformed tags yield
 * partial or empty results instead of throwing.
 */
export async function readId3(file: Blob): Promise<AudioTags> {
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (header.length < 10 || header[0] !== 0x49 || header[1] !== 0x44 || header[2] !== 0x33) return EMPTY_TAGS;
  const major = header[3] ?? 0;
  if (major !== 3 && major !== 4) return EMPTY_TAGS; // v2.2 (3-char frame ids) not supported
  const flags = header[5] ?? 0;
  const size = synchsafe(header, 6);
  if (size <= 0 || size > MAX_TAG_BYTES) return EMPTY_TAGS;

  let body: Uint8Array = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
  if (major === 3 && flags & 0x80) body = removeUnsynchronisation(body);
  let pos = 0;
  if (flags & 0x40) {
    // Extended header: v2.3 size excludes its own 4 bytes, v2.4 (synchsafe) includes them.
    pos = major === 3 ? 4 + readUint32(body, 0) : synchsafe(body, 0);
  }

  const tags: AudioTags = { ...EMPTY_TAGS };
  let coverType = -1;
  while (pos + 10 <= body.length) {
    const id = String.fromCharCode(...body.subarray(pos, pos + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) break; // padding or garbage
    const frameSize = major === 4 ? synchsafe(body, pos + 4) : readUint32(body, pos + 4);
    const start = pos + 10;
    const end = start + frameSize;
    if (frameSize <= 0 || end > body.length) break;
    let frame = body.subarray(start, end);
    if (major === 4) {
      // v2.4 per-frame format flags: data-length indicator (4 bytes) and unsynchronisation.
      const format = body[pos + 9] ?? 0;
      if (format & 0x0c) {
        pos = end; // compressed or encrypted: skip
        continue;
      }
      if (format & 0x01) frame = frame.subarray(4);
      if (format & 0x02 || flags & 0x80) frame = removeUnsynchronisation(frame);
    }
    switch (id) {
      case 'TIT2':
        tags.title = decodeText(frame);
        break;
      case 'TPE1':
        tags.artist = decodeText(frame);
        break;
      case 'TPE2':
        tags.albumArtist = decodeText(frame);
        break;
      case 'TALB':
        tags.album = decodeText(frame);
        break;
      case 'APIC': {
        const pic = decodeApic(frame);
        // Prefer the front cover (type 3); otherwise keep the first picture.
        if (pic && coverType !== 3 && (pic.type === 3 || coverType === -1)) {
          tags.cover = { data: pic.data, mimeType: pic.mimeType };
          coverType = pic.type;
        }
        break;
      }
    }
    pos = end;
  }
  return tags;
}

function synchsafe(b: Uint8Array, o: number): number {
  return (
    (((b[o] ?? 0) & 0x7f) << 21) |
    (((b[o + 1] ?? 0) & 0x7f) << 14) |
    (((b[o + 2] ?? 0) & 0x7f) << 7) |
    ((b[o + 3] ?? 0) & 0x7f)
  );
}

function readUint32(b: Uint8Array, o: number): number {
  return (((b[o] ?? 0) << 24) | ((b[o + 1] ?? 0) << 16) | ((b[o + 2] ?? 0) << 8) | (b[o + 3] ?? 0)) >>> 0;
}

function removeUnsynchronisation(b: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < b.length; i++) {
    const v = b[i] ?? 0;
    out.push(v);
    if (v === 0xff && b[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

const decoders = ['latin1', 'utf-16', 'utf-16be', 'utf-8'] as const;

function decodeString(bytes: Uint8Array, encoding: number): string {
  return new TextDecoder(decoders[encoding] ?? 'latin1').decode(bytes);
}

/** Text frame: [encoding][text…]; multiple values are null-separated — keep the first. */
function decodeText(frame: Uint8Array): string | null {
  if (frame.length < 2) return null;
  const encoding = frame[0] ?? 0;
  const text = decodeString(frame.subarray(1), encoding).split('\u0000')[0]?.trim();
  return text || null;
}

/** Index just after the terminator of a null-terminated string in `encoding`. */
function skipTerminated(b: Uint8Array, from: number, encoding: number): number {
  const wide = encoding === 1 || encoding === 2;
  for (let i = from; i < b.length; i += wide ? 2 : 1) {
    if (b[i] === 0 && (!wide || b[i + 1] === 0)) return i + (wide ? 2 : 1);
  }
  return -1;
}

function decodeApic(frame: Uint8Array): { type: number; mimeType: string; data: Uint8Array } | null {
  const encoding = frame[0] ?? 0;
  const mimeEnd = skipTerminated(frame, 1, 0);
  if (mimeEnd < 0) return null;
  let mimeType = decodeString(frame.subarray(1, mimeEnd - 1), 0).toLowerCase();
  const type = frame[mimeEnd] ?? 0;
  const dataStart = skipTerminated(frame, mimeEnd + 1, encoding);
  if (dataStart < 0 || dataStart >= frame.length) return null;
  const data = frame.slice(dataStart);
  if (!mimeType.includes('/')) mimeType = `image/${mimeType === 'png' ? 'png' : 'jpeg'}`;
  return isSafeImage(data) ? { type, mimeType: sniffImage(data) ?? mimeType, data } : null;
}

function isSafeImage(d: Uint8Array): boolean {
  return sniffImage(d) !== null;
}
