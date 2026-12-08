import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { importAudiobook, importAudioFile, type ImportDeps } from '../../src/application/importAudio';
import { DomainError } from '../../src/domain/errors';
import { quickFingerprint } from '../../src/infrastructure/storage/fingerprint';
import { readTags } from '../../src/infrastructure/metadata/readTags';
import { FakeClock, InMemoryCoverStore, InMemoryFileStore, InMemoryLibrary } from '../support/fakes';

async function fixture(name = 'BookByBook Tests - Synthetic Tone.mp3') {
  const bytes = await readFile(new URL('../fixtures/tone-90s.mp3', import.meta.url));
  return new File([bytes], name, { type: 'audio/mpeg' });
}

function deps(): ImportDeps & { files: InMemoryFileStore; library: InMemoryLibrary } {
  let n = 0;
  return {
    files: new InMemoryFileStore(),
    library: new InMemoryLibrary(),
    clock: new FakeClock(),
    newId: () => `id-${++n}`,
    fingerprint: quickFingerprint,
  };
}

describe('importAudioFile', () => {
  it('imports a valid MP3 as a work with one audio edition and one file', async () => {
    const d = deps();
    const { work, edition, files } = await importAudioFile(await fixture(), d);
    const file = files[0]!;
    expect(work).toMatchObject({ title: 'Synthetic Tone', author: 'BookByBook Tests' });
    expect(edition).toMatchObject({ workId: work.id, kind: 'audio' });
    expect(file).toMatchObject({ editionId: edition.id, index: 0, mimeType: 'audio/mpeg' });
    expect(file.fingerprint).toMatch(/^qfp1:[0-9a-f]{64}$/);
    expect(d.files.blobs.get(file.id)?.size).toBe(file.sizeBytes);
  });

  it('rejects files whose content is not audio, even with an .mp3 name', async () => {
    const fake = new File(['<script>alert(1)</script>'], 'evil.mp3', { type: 'audio/mpeg' });
    await expect(importAudioFile(fake, deps())).rejects.toMatchObject({ code: 'unsupported-format' });
  });

  it('rejects empty files', async () => {
    await expect(importAudioFile(new File([], 'x.mp3'), deps())).rejects.toBeInstanceOf(DomainError);
  });

  it('detects duplicates by content, not by name', async () => {
    const d = deps();
    await importAudioFile(await fixture('a.mp3'), d);
    await expect(importAudioFile(await fixture('renamed.mp3'), d)).rejects.toMatchObject({
      code: 'duplicate',
    });
  });

  it('does not create a work when storing the bytes fails (e.g. quota)', async () => {
    const d = deps();
    d.files.failWith = new DomainError('storage-full', 'full');
    await expect(importAudioFile(await fixture(), d)).rejects.toMatchObject({ code: 'storage-full' });
    expect(d.library.works.size).toBe(0);
  });

  it('imports several files as one book with chapters in natural order', async () => {
    const d = deps();
    const read = async (n: string) =>
      new File([await readFile(new URL(`../fixtures/${n}`, import.meta.url))], n);
    const inputs = await Promise.all(
      ['Livro Teste - Capitulo 10.mp3', 'Livro Teste - Capitulo 2.mp3', 'Livro Teste - Capitulo 1.mp3'].map(
        read,
      ),
    );
    const { work, files } = await importAudiobook(inputs, d, { probeDuration: async () => 4 });
    expect(work.title).toBe('Livro Teste');
    expect(work.author).toBeNull();
    expect(files.map((f) => [f.index, f.originalName, f.durationSec])).toEqual([
      [0, 'Livro Teste - Capitulo 1.mp3', 4],
      [1, 'Livro Teste - Capitulo 2.mp3', 4],
      [2, 'Livro Teste - Capitulo 10.mp3', 4],
    ]);
    expect(d.library.editions.size).toBe(1);
  });

  it('uses the title chosen by the user', async () => {
    const { work } = await importAudiobook([await fixture()], deps(), { title: '  Meu título ' });
    expect(work.title).toBe('Meu título');
  });

  it('is all-or-nothing: an invalid chapter aborts the whole book before writing', async () => {
    const d = deps();
    const bad = new File(['not audio'], 'cap 2.mp3');
    await expect(importAudiobook([await fixture('cap 1.mp3'), bad], d)).rejects.toMatchObject({
      code: 'unsupported-format',
      fileName: 'cap 2.mp3',
    });
    expect(d.files.blobs.size).toBe(0);
    expect(d.library.works.size).toBe(0);
  });

  it('rolls back bytes already written when storage fails midway', async () => {
    const d = deps();
    const read = async (n: string) =>
      new File([await readFile(new URL(`../fixtures/${n}`, import.meta.url))], n);
    const inputs = await Promise.all(
      ['Livro Teste - Capitulo 1.mp3', 'Livro Teste - Capitulo 2.mp3'].map(read),
    );
    let calls = 0;
    const put = d.files.put.bind(d.files);
    d.files.put = async (id, blob) => {
      if (++calls === 2) throw new DomainError('storage-full', 'full');
      await put(id, blob);
    };
    await expect(importAudiobook(inputs, d)).rejects.toMatchObject({ code: 'storage-full' });
    expect(d.files.blobs.size).toBe(0);
  });

  it('refuses to start when there is not enough free space', async () => {
    const d = deps();
    await expect(
      importAudiobook([await fixture()], d, { availableBytes: async () => 1024 }),
    ).rejects.toMatchObject({
      code: 'insufficient-space',
    });
    expect(d.files.blobs.size).toBe(0);
  });

  it('rejects the same file twice in one selection', async () => {
    await expect(
      importAudiobook([await fixture('a.mp3'), await fixture('b.mp3')], deps()),
    ).rejects.toMatchObject({
      code: 'duplicate',
    });
  });

  describe('embedded metadata', () => {
    const tagged = async (name: string, as = name) =>
      new File([await readFile(new URL(`../fixtures/${name}`, import.meta.url))], as);

    it('uses tag title/author and stores the embedded cover', async () => {
      const d = { ...deps(), covers: new InMemoryCoverStore() };
      const { work } = await importAudiobook([await tagged('tagged.m4b', 'qualquer.m4b')], d, { readTags });
      expect(work).toMatchObject({ title: 'M4B Capítulo Um', author: 'Autora Sintética' });
      expect(work.coverId).not.toBeNull();
      const cover = d.covers.covers.get(work.coverId ?? '');
      expect(cover?.type).toBe('image/png');
      expect(d.library.works.get(work.id)?.coverId).toBe(work.coverId);
    });

    it('lets the title typed by the user win over tags', async () => {
      const d = { ...deps(), covers: new InMemoryCoverStore() };
      const { work } = await importAudiobook([await tagged('tagged-id3v23.mp3')], d, {
        readTags,
        title: 'Meu título',
      });
      expect(work.title).toBe('Meu título');
      expect(work.author).toBe('Autora Sintética');
    });

    it('removes the stored cover when the import fails', async () => {
      const d = { ...deps(), covers: new InMemoryCoverStore() };
      d.library.saveImport = async () => {
        throw new Error('disk');
      };
      await expect(importAudiobook([await tagged('tagged-id3v24.mp3')], d, { readTags })).rejects.toThrow();
      expect(d.covers.covers.size).toBe(0);
      expect(d.files.blobs.size).toBe(0);
    });
  });
});
