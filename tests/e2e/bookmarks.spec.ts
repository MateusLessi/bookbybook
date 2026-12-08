import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { audioTime, expectPlaying } from './helpers';
import { serveDist } from './staticServer';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

test('bookmarks with notes: create, edit, search, jump, export Markdown, delete', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);
  await page
    .getByTestId('import-input')
    .setInputFiles(['Livro Teste - Capitulo 1.mp3', 'Livro Teste - Capitulo 2.mp3'].map(fixture));
  await page.getByRole('dialog').getByRole('button', { name: 'Importar' }).click();
  await expect(page.getByTestId('library')).toContainText('Livro Teste');
  // The import toast sits over the header buttons until it hides by itself; close it now.
  await page.getByRole('status').getByRole('button', { name: 'Fechar' }).click();

  await page.getByRole('button', { name: 'Ouvir Livro Teste' }).click();
  await expectPlaying(page);

  // Bookmark in chapter 2 with a title and a multi-line note.
  await page.getByRole('button', { name: 'Próximo capítulo' }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 2 de 2');
  await page.getByTestId('play-toggle').click();
  await page.evaluate(() => {
    (document.querySelector('[data-testid=audio]') as HTMLAudioElement).currentTime = 2;
  });
  await page.getByTestId('add-bookmark').click();
  const dialog = page.getByRole('dialog', { name: /Marcador em 0:02/ });
  await dialog.getByLabel('Título').fill('Olhos de ressaca');
  await dialog.getByLabel('Anotação').fill('Primeira linha\n*segunda* linha');
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(dialog).toBeHidden();

  // A second, untitled bookmark in chapter 1.
  await page.getByRole('button', { name: 'Capítulo anterior' }).click();
  await page.getByRole('button', { name: 'Capítulo anterior' }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 1 de 2');
  await page.getByTestId('add-bookmark').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  const inPlayer = page.getByTestId('player-bookmarks');
  await expect(inPlayer).toContainText('Marcadores (2)');

  // Bookmarks screen: search is accent-insensitive and covers notes.
  await page.getByRole('link', { name: 'Marcadores' }).click();
  const list = page.getByRole('region', { name: 'Marcadores' }).getByTestId('bookmark-list');
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('searchbox').fill('SEGUNDA olhos');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Cap. 2 · 0:02');

  // Export the filtered result as Markdown (download on desktop).
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar resultados' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^bookbybook-marcadores-\d{4}-\d{2}-\d{2}\.md$/);
  const markdown = await readFile(await download.path(), 'utf8');
  expect(markdown).toContain('## Livro Teste');
  expect(markdown).toContain('- **Cap. 2 · 0:02** Olhos de ressaca');
  expect(markdown).toContain('  > \\*segunda\\* linha');

  // Tapping a bookmark jumps there and plays.
  await list.getByRole('button', { name: /Ouvir a partir de Cap\. 2 · 0:02/ }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 2 de 2');
  await expect.poll(() => audioTime(page)).toBeGreaterThanOrEqual(2);

  // Delete it.
  await list.getByRole('button', { name: 'Editar marcador em Cap. 2 · 0:02' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('searchbox').fill('');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await server.close();
});
