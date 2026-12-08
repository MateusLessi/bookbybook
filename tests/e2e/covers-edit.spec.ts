import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expectPlaying } from './helpers';
import { serveDist } from './staticServer';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

test('reads title, author and cover from an M4B, then edits the book', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);

  await page.getByTestId('import-input').setInputFiles(fixture('tagged.m4b'));
  const library = page.getByTestId('library');
  await expect(library).toContainText('M4B Capítulo Um');
  await expect(library).toContainText('Autora Sintética');
  const cover = library.locator('img');
  await expect(cover).toHaveAttribute('src', /^blob:/);
  expect(await cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(64);

  // Lock-screen artwork uses the book cover.
  await page.getByRole('button', { name: 'Ouvir M4B Capítulo Um' }).click();
  await expectPlaying(page);
  await expect
    .poll(() => page.evaluate(() => navigator.mediaSession.metadata?.artwork[0]?.src ?? ''))
    .toMatch(/^blob:/);

  // Edit title/author/description and remove the cover.
  await page.getByRole('button', { name: 'Editar M4B Capítulo Um' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar livro' });
  await dialog.getByLabel('Título').fill('Meu Livro');
  await dialog.getByLabel('Autor(a)').fill('Eu Mesma');
  await dialog.getByLabel('Descrição').fill('Notas sobre o livro');
  await dialog.getByRole('button', { name: 'Remover capa' }).click();
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(dialog).toBeHidden();

  await expect(library).toContainText('Meu Livro');
  await expect(library).toContainText('Eu Mesma');
  await expect(library.locator('img')).toHaveCount(0);
  await expect(page.getByTestId('now-playing').first()).toHaveText('Meu Livro');
  await expect
    .poll(() => page.evaluate(() => navigator.mediaSession.metadata?.title ?? ''))
    .toBe('Meu Livro');

  // Pick a new cover from an image file; survives a reload.
  await page.getByRole('button', { name: 'Editar Meu Livro' }).click();
  await dialog.getByText('Escolher capa').click();
  await dialog.locator('input[type=file]').setInputFiles(fixture('cover-64.png'));
  await expect(dialog.locator('img')).toHaveAttribute('src', /^blob:/);
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(dialog).toBeHidden();
  await expect(library.locator('img')).toHaveAttribute('src', /^blob:/);
  await page.reload();
  await expect(page.getByTestId('library').locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(page.getByTestId('library')).toContainText('Meu Livro');

  // An empty title cannot be saved.
  await page.getByRole('button', { name: 'Editar Meu Livro' }).click();
  await dialog.getByLabel('Título').fill('  ');
  await expect(dialog.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  await server.close();
});
