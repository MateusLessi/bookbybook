import { EMPTY_TAGS, type AudioTags } from '../../domain/tags';
import { sniffImage } from '../../domain/image';

const MAX_ITEM_BYTES = 16 * 1024 * 1024;

interface Atom {
  type: string;
  start: number; // offset of the atom header
  dataStart: number; // offset of the payload
  end: number;
}

/**
 * Reads iTunes-style metadata from M4A/M4B (moov/udta/meta/ilst): ©nam, ©ART,
 * aART, ©alb and covr. Walks atom headers with Blob.slice, so only small
 * pieces of the file are read even when "moov" sits at the end of a 1 GB book.
 */
export async function readMp4(file: Blob): Promise<AudioTags> {
  const moov = await find(file, 0, file.size, 'moov');
  if (!moov) return EMPTY_TAGS;
  const udta = await find(file, moov.dataStart, moov.end, 'udta');
  if (!udta) return EMPTY_TAGS;
  const meta = await find(file, udta.dataStart, udta.end, 'meta');
  if (!meta) return EMPTY_TAGS;
  // "meta" is a full box: 4 bytes of version/flags before its children.
  const ilst = await find(file, meta.dataStart + 4, meta.end, 'ilst');
  if (!ilst) return EMPTY_TAGS;

  const tags: AudioTags = { ...EMPTY_TAGS };
  for (const item of await children(file, ilst.dataStart, ilst.end)) {
    const data = await find(file, item.dataStart, item.end, 'data');
    if (!data || data.end - data.dataStart > MAX_ITEM_BYTES || data.end - data.dataStart < 8) continue;
    const payload = new Uint8Array(await file.slice(data.dataStart + 8, data.end).arrayBuffer()); // skip type + locale
    switch (item.type) {
      case '©nam':
        tags.title = text(payload);
        break;
      case '©ART':
        tags.artist = text(payload);
        break;
      case 'aART':
        tags.albumArtist = text(payload);
        break;
      case '©alb':
        tags.album = text(payload);
        break;
      case 'covr': {
        const mimeType = sniffImage(payload);
        if (mimeType && !tags.cover) tags.cover = { data: payload, mimeType };
        break;
      }
    }
  }
  return tags;
}

function text(bytes: Uint8Array): string | null {
  return new TextDecoder('utf-8').decode(bytes).replaceAll('\u0000', '').trim() || null;
}

async function header(file: Blob, offset: number, limit: number): Promise<Atom | null> {
  if (offset + 8 > limit) return null;
  const h = new DataView(await file.slice(offset, offset + 16).arrayBuffer());
  let size = h.getUint32(0);
  const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
  let dataStart = offset + 8;
  if (size === 1) {
    if (h.byteLength < 16) return null;
    size = Number(h.getBigUint64(8));
    dataStart = offset + 16;
  } else if (size === 0) {
    size = limit - offset;
  }
  const end = offset + size;
  if (size < 8 || end > limit) return null;
  return { type, start: offset, dataStart, end };
}

async function children(file: Blob, from: number, to: number): Promise<Atom[]> {
  const out: Atom[] = [];
  let offset = from;
  // Bounded loop: a malformed file cannot make us spin forever.
  for (let guard = 0; guard < 10_000 && offset < to; guard++) {
    const atom = await header(file, offset, to);
    if (!atom) break;
    out.push(atom);
    offset = atom.end;
  }
  return out;
}

async function find(file: Blob, from: number, to: number, type: string): Promise<Atom | null> {
  return (await children(file, from, to)).find((a) => a.type === type) ?? null;
}
