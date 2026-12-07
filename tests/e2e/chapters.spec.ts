import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { serveDist } from './staticServer';

const chapter = (n: number) =>
  fileURLToPath(new URL(`../fixtures/Livro Teste - Capitulo ${String(n)}.mp3`, import.meta.url));

test('several files become one book with chapters; playback advances to the next chapter', async ({
  page,
}) => {
  const server = await serveDist();
  await page.goto(server.url);

  await page.getByTestId('import-input').setInputFiles([chapter(10), chapter(2), chapter(1)]);
  const dialog = page.getByRole('dialog', { name: 'Importar 3 arquivos' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Título do livro' })).toHaveValue('Livro Teste');
  await expect(dialog.getByRole('listitem')).toHaveText([
    'Livro Teste - Capitulo 1.mp3',
    'Livro Teste - Capitulo 2.mp3',
    'Livro Teste - Capitulo 10.mp3',
  ]);
  await dialog.getByRole('button', { name: 'Importar' }).click();

  await expect(page.getByTestId('library').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('book-progress')).toHaveText('3 capítulos');

  await page.getByRole('button', { name: /^Ouvir Livro Teste/ }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 1 de 3');
  // Each chapter is 4 s long: playback must continue by itself.
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 2 de 3', { timeout: 10_000 });

  await page.getByRole('button', { name: 'Próximo capítulo' }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 3 de 3 · Livro Teste - Capitulo 10');
  await expect(page.getByTestId('book-progress')).toContainText('cap. 3 de 3', { timeout: 10_000 });

  // Delete with the in-app confirmation dialog.
  await page.getByRole('button', { name: 'Excluir Livro Teste' }).click();
  const confirm = page.getByRole('dialog', { name: 'Excluir livro' });
  await confirm.getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByText('Sua biblioteca está vazia')).toBeVisible();
  await server.close();
});

test('choosing "separate books" imports each file as its own book', async ({ page }) => {
  const server = await serveDist();
  await page.goto(server.url);
  await page.getByTestId('import-input').setInputFiles([chapter(1), chapter(2)]);
  const dialog = page.getByRole('dialog', { name: 'Importar 2 arquivos' });
  await dialog.getByRole('radio', { name: /Livros separados/ }).check();
  await dialog.getByRole('button', { name: 'Importar' }).click();
  await expect(page.getByTestId('library').getByRole('listitem')).toHaveCount(2);
  await server.close();
});
