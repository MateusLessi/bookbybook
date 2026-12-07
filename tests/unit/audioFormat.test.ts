import { describe, expect, it } from 'vitest';
import { detectAudioFormat, titleFromFileName } from '../../src/domain/audioFormat';

const bytes = (...b: number[]) => new Uint8Array(b);

describe('detectAudioFormat', () => {
  it('detects MP3 with ID3 tag', () => {
    expect(detectAudioFormat(bytes(0x49, 0x44, 0x33, 4, 0))).toBe('mp3');
  });
  it('detects raw MPEG frame sync', () => {
    expect(detectAudioFormat(bytes(0xff, 0xfb, 0x90, 0x00))).toBe('mp3');
  });
  it('detects M4A/M4B (ISO BMFF ftyp box)', () => {
    expect(detectAudioFormat(bytes(0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x42, 0x20))).toBe(
      'mp4-audio',
    );
  });
  it('rejects anything else, regardless of file name', () => {
    expect(detectAudioFormat(bytes(0x3c, 0x73, 0x63, 0x72))).toBeNull(); // "<scr"
    expect(detectAudioFormat(bytes(0x25, 0x50, 0x44, 0x46))).toBeNull(); // "%PDF"
    expect(detectAudioFormat(bytes())).toBeNull();
  });
});

describe('titleFromFileName', () => {
  it('splits "Author - Title"', () => {
    expect(titleFromFileName('Machado de Assis - Dom Casmurro.mp3')).toEqual({
      author: 'Machado de Assis',
      title: 'Dom Casmurro',
    });
  });
  it('falls back to the base name', () => {
    expect(titleFromFileName('capitulo_01.mp3')).toEqual({ author: null, title: 'capitulo 01' });
  });
});
