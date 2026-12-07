import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audioTime, expectPlaying } from './helpers';
import { serveDist } from './staticServer';

/**
 * Large-file check (Chromium only): ~3 h at 128 kbps ≈ 170 MB, generated on the
 * fly so no big binary lives in the repo. Skipped when ffmpeg is unavailable.
 */
const LARGE = join(tmpdir(), 'bookbybook-large-3h.mp3');
const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

test.skip(!hasFfmpeg, 'ffmpeg not available');

test('imports a ~170 MB MP3 into OPFS and seeks near the end', async ({ page }) => {
  test.setTimeout(300_000);
  if (!existsSync(LARGE)) {
    execFileSync('node', ['scripts/make-fixture.mjs', LARGE, String(3 * 3600), '128k'], { stdio: 'inherit' });
  }
  const size = statSync(LARGE).size;
  const server = await serveDist();
  await page.goto(`${server.url}#/storage`);
  await expect(page.getByTestId('storage-backend')).toContainText('OPFS');
  await page.goto(`${server.url}#/library`);

  const started = Date.now();
  await page.getByTestId('import-input').setInputFiles(LARGE);
  await expect(page.getByTestId('library')).toContainText('bookbybook-large-3h', { timeout: 240_000 });
  const importMs = Date.now() - started;

  // The OPFS copy must be byte-complete.
  const stored = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('audio');
    let total = 0;
    for await (const handle of dir.values()) {
      if (handle.kind === 'file') total += (await handle.getFile()).size;
    }
    return total;
  });
  expect(stored).toBe(size);

  await page.getByRole('button', { name: 'Ouvir' }).click();
  await expectPlaying(page);
  // Click at ~99% of the progress bar (a real pointer event, like a user).
  const slider = page.getByRole('slider', { name: 'Posição' });
  const box = (await slider.boundingBox())!;
  await slider.click({ position: { x: box.width * 0.99, y: box.height / 2 } });
  await expect.poll(() => audioTime(page)).toBeGreaterThan(3 * 3600 * 0.95);
  await expectPlaying(page);

  test.info().annotations.push({
    type: 'large-file',
    description: `${(size / 1e6).toFixed(0)} MB imported in ${importMs} ms`,
  });
  console.log(`[large-file] ${(size / 1e6).toFixed(1)} MB imported in ${importMs} ms`);
  await server.close();
});
