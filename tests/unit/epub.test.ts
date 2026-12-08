// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { detectTextFormat } from '../../src/domain/textFormat';
import { EpubError, openEpub, resolvePath } from '../../src/infrastructure/text/epub';
import { EpubResources, renderSection } from '../../src/infrastructure/text/epubSection';

const fixture = async () => new Uint8Array(await readFile('tests/fixtures/livro-teste.epub'));

describe('openEpub', () => {
  it('reads metadata, spine, cover and the EPUB 3 nav', async () => {
    const bytes = await fixture();
    expect(detectTextFormat(bytes.subarray(0, 64), 'sem-extensao')).toBe('epub');
    const book = openEpub(bytes);
    expect(book).toMatchObject({ title: 'Livro Teste', author: 'Autora Sintética', language: 'pt-BR' });
    expect(book.spine.map((s) => s.path)).toEqual([
      'OEBPS/text/title.xhtml',
      'OEBPS/text/cap1.xhtml',
      'OEBPS/text/cap2.xhtml',
    ]);
    expect(book.coverPath).toBe('OEBPS/images/cover.png');
    expect(book.toc).toEqual([
      { title: 'Capítulo 1', section: 1, depth: 0 },
      { title: 'Capítulo 2', section: 2, depth: 0, fragment: 'inicio' },
    ]);
  });

  it('falls back to the EPUB 2 NCX', () => {
    const files = {
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8(
        '<container><rootfiles><rootfile full-path="a.opf"/></rootfiles></container>',
      ),
      'a.opf': strToU8(`<package><metadata><title>X</title></metadata><manifest>
        <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
        <item id="c" href="c%201.html" media-type="application/xhtml+xml"/></manifest>
        <spine toc="ncx"><itemref idref="c"/></spine></package>`),
      'toc.ncx': strToU8(`<ncx><navMap><navPoint><navLabel><text>Um</text></navLabel>
        <content src="c%201.html"/><navPoint><navLabel><text>Sub</text></navLabel>
        <content src="c%201.html#s"/></navPoint></navPoint></navMap></ncx>`),
      'c 1.html': strToU8('<html><body><p>oi</p></body></html>'),
    };
    const book = openEpub(zipSync(files));
    expect(book.toc).toEqual([
      { title: 'Um', section: 0, depth: 0 },
      { title: 'Sub', section: 0, depth: 1, fragment: 's' },
    ]);
  });

  it('rejects DRM-encrypted content and broken archives', () => {
    const drm = zipSync({
      'META-INF/encryption.xml': strToU8(
        '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>',
      ),
    });
    expect(() => openEpub(drm)).toThrow(new EpubError('drm'));
    expect(() => openEpub(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2]))).toThrow(EpubError);
  });

  it('resolves relative paths', () => {
    expect(resolvePath('OEBPS/text/a.xhtml', '../img/b%20c.png#x')).toEqual({
      path: 'OEBPS/img/b c.png',
      fragment: 'x',
    });
  });
});

describe('renderSection', () => {
  it('removes scripts and handlers, rewrites resources and links', async () => {
    const book = openEpub(await fixture());
    const resources = new EpubResources(book);
    const title = renderSection(book, 0, resources, { fontSizePercent: 100, dark: false });
    expect(title).not.toContain('<script');
    expect(title).toMatch(/<img src="blob:[^"]+" alt="Capa">/);

    const cap1 = renderSection(book, 1, resources, { fontSizePercent: 120, dark: true });
    expect(cap1).not.toMatch(/onclick/i);
    expect(cap1).toContain('data-bbb-href="OEBPS/text/cap2.xhtml#inicio"');
    expect(cap1).toContain('color: #2888ba');
    expect(cap1).toMatch(/url\("blob:[^"]+"\)/);
    expect(cap1).toContain('font-size: 120%');
    resources.dispose();
  });
});
