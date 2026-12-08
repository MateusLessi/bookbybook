import { detectAudioFormat, SNIFF_BYTES } from '../../domain/audioFormat';
import { EMPTY_TAGS, type AudioTags } from '../../domain/tags';
import { readId3 } from './id3';
import { readMp4 } from './mp4';

/** Best effort: never throws; unknown or malformed metadata gives empty tags. */
export async function readTags(file: Blob): Promise<AudioTags> {
  try {
    const format = detectAudioFormat(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
    if (format === 'mp3') return await readId3(file);
    if (format === 'mp4-audio') return await readMp4(file);
  } catch (error) {
    console.warn('[bookbybook] could not read tags', error);
  }
  return EMPTY_TAGS;
}
