import { describe, expect, it } from 'vitest';
import {
  applyOverrides,
  audioChapterForText,
  autoMapChapters,
  chapterAtSection,
  chapterNumber,
  decodeText,
  locationAtFraction,
  locationFraction,
  splitTxt,
} from '../../src/domain/reading';
import { detectTextFormat } from '../../src/domain/textFormat';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('detectTextFormat', () => {
  it('recognises PDF and spec-compliant EPUB by content', () => {
    expect(detectTextFormat(bytes('%PDF-1.7\n'), 'x.bin')).toBe('pdf');
    const epub = new Uint8Array(64);
    epub.set([0x50, 0x4b, 0x03, 0x04]);
    epub.set(bytes('mimetypeapplication/epub+zip'), 30);
    expect(detectTextFormat(epub, 'livro')).toBe('epub');
  });
  it('accepts a ZIP as EPUB only by name when the mimetype entry is missing', () => {
    const zip = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
    expect(detectTextFormat(zip, 'a.epub')).toBe('epub');
    expect(detectTextFormat(zip, 'a.zip')).toBeNull();
  });
  it('accepts TXT only by name/type and without NUL bytes', () => {
    expect(detectTextFormat(bytes('Olá'), 'a.txt')).toBe('txt');
    expect(detectTextFormat(bytes('Olá'), 'a', 'text/plain')).toBe('txt');
    expect(detectTextFormat(Uint8Array.from([65, 0, 66]), 'a.txt')).toBeNull();
    expect(detectTextFormat(bytes('Olá'), 'a.mp3')).toBeNull();
  });
});

describe('plain text', () => {
  it('splits at chapter headings and joins wrapped lines', () => {
    const text =
      '﻿Prefácio curto.\r\n\r\nCAPÍTULO I\n\nEra uma\nvez.\n\nFim do um.\n\nCapítulo 2 — A volta\n\nOutro.';
    const s = splitTxt(text, (n) => `Parte ${String(n)}`);
    expect(s.map((x) => x.title)).toEqual(['Parte 1', 'CAPÍTULO I', 'Capítulo 2 — A volta']);
    expect(s[1]?.paragraphs).toEqual(['Era uma vez.', 'Fim do um.']);
  });
  it('splits very long text without headings into chunks', () => {
    const text = Array.from({ length: 900 }, (_, i) => `p${String(i)}`).join('\n\n');
    expect(splitTxt(text, (n) => String(n)).map((s) => s.paragraphs.length)).toEqual([400, 400, 100]);
  });
  it('decodes UTF-8, falling back to Windows-1252', () => {
    expect(decodeText(bytes('ação'))).toBe('ação');
    expect(decodeText(Uint8Array.from([0x61, 0xe7, 0xe3, 0x6f]))).toBe('ação');
  });
});

describe('locations', () => {
  it('converts between location and fraction', () => {
    expect(locationFraction({ section: 1, offset: 0.5 }, 4)).toBe(0.375);
    expect(locationAtFraction(0.375, 4)).toEqual({ section: 1, offset: 0.5 });
    expect(locationAtFraction(1, 4)).toEqual({ section: 3, offset: 1 });
  });
  it('finds the chapter that contains a section', () => {
    const toc = [
      { title: 'A', section: 1 },
      { title: 'B', section: 4 },
    ];
    expect(chapterAtSection(toc, 0)).toBe(0);
    expect(chapterAtSection(toc, 5)).toBe(1);
  });
});

describe('chapter mapping', () => {
  it('reads chapter numbers in several styles', () => {
    expect(chapterNumber('Capítulo 12 - O fim')).toBe(12);
    expect(chapterNumber('CHAPTER XIV')).toBe(14);
    expect(chapterNumber('03 Introdução')).toBe(3);
    expect(chapterNumber('Prólogo')).toBeNull();
  });
  it('maps by order, by number, or proportionally', () => {
    expect(autoMapChapters(['a', 'b'], ['x', 'y'])).toEqual([0, 1]);
    expect(
      autoMapChapters(['Capítulo 1', 'Capítulo 2'], ['Capa', 'Prólogo', 'I', 'Capítulo 1', 'Capítulo 2']),
    ).toEqual([3, 4]);
    expect(
      autoMapChapters(
        ['a', 'b', 'c'],
        ['1', '2', '3', '4', '5'].map((s) => `t${s}`),
      ),
    ).toEqual([0, 2, 4]);
    expect(autoMapChapters(['único'], ['a', 'b'])).toEqual([0]);
  });
  it('applies overrides and maps text back to audio', () => {
    const mapping = applyOverrides([0, 2, 4], { 1: 3 });
    expect(mapping).toEqual([0, 3, 4]);
    expect(audioChapterForText(mapping, 3)).toBe(1);
    expect(audioChapterForText(mapping, 2)).toBe(0);
    expect(audioChapterForText(mapping, 9)).toBe(2);
  });
});
