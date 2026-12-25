import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expectPlaying } from './helpers';
import { serveDist } from './staticServer';

const FIXTURE = fileURLToPath(new URL('../fixtures/tone-90s.mp3', import.meta.url));

test('phone layout: bottom navigation, mini player and full-screen player', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const server = await serveDist();
  await page.goto(server.url);

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(nav).toBeVisible();
  expect((await nav.boundingBox())!.y).toBeGreaterThan(700); // at the bottom, reachable with one hand

  await page.getByTestId('import-input').setInputFiles(FIXTURE);
  await page.getByRole('button', { name: /^Ouvir/ }).click();
  await expectPlaying(page);

  const mini = page.getByRole('region', { name: 'Player' });
  await expect(mini).toContainText('Synthetic Tone');
  await mini.getByRole('button', { name: 'Abrir player' }).click();
  const sheet = page.getByRole('dialog', { name: 'Tocando agora' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Pausar' }).click();
  await expect(sheet.getByRole('button', { name: 'Reproduzir' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await server.close();
});

test('settings persist across reloads: language and theme', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/settings`);
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await server.close();
});

test('sync is optional: without a configured server it says so and nothing leaves the device', async ({
  page,
}) => {
  const server = await serveDist();
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(server.url) && !r.url().startsWith('data:') && !r.url().startsWith('blob:'))
      outside.push(r.url());
  });
  await page.goto(`${server.url}#/settings`);
  const section = page.getByRole('region', { name: 'Sincronização entre aparelhos' });
  await expect(section).toContainText('não tem um servidor de sincronização configurado');
  await expect(section).toContainText('Arquivos de áudio e livros nunca saem do aparelho');
  await expect(section.getByRole('textbox')).toHaveCount(0);
  expect(outside).toEqual([]);
  await server.close();
});
