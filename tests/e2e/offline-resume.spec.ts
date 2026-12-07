import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { audioTime, expectPlaying, storedPosition, waitForServiceWorker } from './helpers';
import { serveDist } from './staticServer';

const FIXTURE = fileURLToPath(new URL('../fixtures/tone-90s.mp3', import.meta.url));

test('import an MP3, play, pause, go offline (server stopped), reopen and resume', async ({
  page,
  context,
}) => {
  const server = await serveDist();
  await page.goto(server.url);
  await waitForServiceWorker(page);

  // 1. Import
  await page.getByTestId('import-input').setInputFiles({
    name: 'BookByBook Tests - Synthetic Tone.mp3',
    mimeType: 'audio/mpeg',
    buffer: await import('node:fs/promises').then((fs) => fs.readFile(FIXTURE)),
  });
  await expect(page.getByTestId('library')).toContainText('Synthetic Tone');
  await expect(page.getByTestId('book-progress')).toHaveText('Não iniciado');

  // 2. Play, then skip forward 30 s with the player button
  await page.getByRole('button', { name: 'Ouvir' }).click();
  await expectPlaying(page);
  await page.getByRole('button', { name: 'Avançar 30 segundos' }).click();
  await expect.poll(() => audioTime(page)).toBeGreaterThanOrEqual(30);

  // 3. Pause -> progress is flushed immediately
  await page.getByTestId('play-toggle').click();
  await expect.poll(() => storedPosition(page)).toBeGreaterThanOrEqual(30);
  const saved = (await storedPosition(page))!;

  // 4. Kill the network for real: stop the server and emulate offline
  await server.close();
  await context.setOffline(true);
  await page.reload();

  // 5. App shell comes from the service worker; library comes from IndexedDB
  await expect(page.getByTestId('network')).toHaveText('Offline');
  await expect(page.getByTestId('library')).toContainText('Synthetic Tone');
  await expect(page.getByTestId('book-progress')).toContainText('parou em 0:3');

  // 6. Resume: starts ~2 s before the saved position and plays from OPFS
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expectPlaying(page);
  const resumedAt = await audioTime(page);
  expect(resumedAt).toBeGreaterThanOrEqual(saved - 2.5);
  expect(resumedAt).toBeLessThan(saved + 5);
});

test('progress is saved periodically while playing, without relying on pause/pagehide', async ({ page }) => {
  const server = await serveDist();
  await page.goto(server.url);
  await page.getByTestId('import-input').setInputFiles(FIXTURE);
  await page.getByRole('button', { name: 'Ouvir' }).click();
  await expectPlaying(page);
  await page.getByRole('button', { name: 'Avançar 30 segundos' }).click();

  // Keep playing (no pause, no navigation) and watch IndexedDB.
  await expect.poll(() => storedPosition(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(34);
  const playing = await audioTime(page);
  const stored = (await storedPosition(page))!;
  expect(playing - stored).toBeLessThanOrEqual(6); // bounded loss on a crash ≈ save interval
  await server.close();
});
