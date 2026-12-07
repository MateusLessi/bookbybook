import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { importAudioFile, type ImportDeps } from '../../src/application/importAudio';
import { DomainError } from '../../src/domain/errors';
import { quickFingerprint } from '../../src/infrastructure/storage/fingerprint';
import { FakeClock, InMemoryFileStore, InMemoryLibrary } from '../support/fakes';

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
    const { work, edition, file } = await importAudioFile(await fixture(), d);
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
});
