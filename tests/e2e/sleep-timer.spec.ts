import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { audioPaused, expectPlaying } from './helpers';
import { serveDist } from './staticServer';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

test('sleep timer pauses after the chosen listening time', async ({ page }) => {
  // Controlled clock: real audio keeps playing, but we can jump Date.now()/timers ahead.
  await page.clock.install();
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);
  await page.getByTestId('import-input').setInputFiles(fixture('tone-90s.mp3'));
  await page.getByRole('button', { name: 'Ouvir Synthetic Tone' }).click();
  await expectPlaying(page);

  await page.getByTestId('sleep-timer').click();
  const dialog = page.getByRole('dialog', { name: 'Parar de tocar depois de…' });
  // Single-file book: no "end of chapter" option.
  await expect(dialog.getByRole('button', { name: 'Fim do capítulo' })).toHaveCount(0);
  await dialog.getByRole('button', { name: '5 min', exact: true }).click();
  await expect(page.getByTestId('sleep-timer')).toHaveAccessibleName(/Temporizador de sono: [45]:\d\d/);

  await page.clock.fastForward('04:00');
  await expect(page.getByTestId('sleep-timer')).toHaveAccessibleName(/Temporizador de sono: [01]:\d\d/);
  expect(await audioPaused(page)).toBe(false);

  await page.clock.fastForward('01:05');
  await expect.poll(() => audioPaused(page)).toBe(true);
  await expect(page.getByTestId('sleep-timer')).toHaveAccessibleName('Temporizador de sono');
  await server.close();
});

test('sleep timer "end of chapter" stops at the next chapter, paused', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);
  await page
    .getByTestId('import-input')
    .setInputFiles(['Livro Teste - Capitulo 1.mp3', 'Livro Teste - Capitulo 2.mp3'].map(fixture));
  await page.getByRole('dialog').getByRole('button', { name: 'Importar' }).click();
  await page.getByRole('button', { name: 'Ouvir Livro Teste' }).click();
  await expectPlaying(page);

  await page.getByTestId('sleep-timer').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fim do capítulo' }).click();
  await expect(page.getByTestId('sleep-timer')).toHaveAccessibleName('Temporizador de sono: fim do cap.');

  // The 4 s chapter ends: player moves to chapter 2 but stays paused.
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 2 de 2', { timeout: 15_000 });
  await expect.poll(() => audioPaused(page)).toBe(true);
  await page.waitForTimeout(1500);
  expect(await audioPaused(page)).toBe(true);
  await expect(page.getByTestId('sleep-timer')).toHaveAccessibleName('Temporizador de sono');
  await server.close();
});
