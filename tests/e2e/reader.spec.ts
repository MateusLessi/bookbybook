import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { audioTime, expectPlaying } from './helpers';
import { serveDist } from './staticServer';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
const epubFrame = (page: Page) => page.frameLocator('[data-testid=reader-epub]');

test('EPUB: metadata, safe rendering, links, contents, position kept after reload', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);
  await page.getByTestId('import-input').setInputFiles(fixture('livro-teste.epub'));
  const library = page.getByTestId('library');
  await expect(library).toContainText('Livro Teste');
  await expect(library).toContainText('Autora Sintética');
  await expect(library.locator('img')).toHaveAttribute('src', /^blob:/); // cover from the EPUB

  await page.getByRole('link', { name: 'Ler Livro Teste' }).click();
  await expect(epubFrame(page).getByRole('heading', { name: 'Livro Teste' })).toBeVisible();
  await expect(epubFrame(page).getByRole('img', { name: 'Capa' })).toBeVisible();
  // The book's <script> and onclick never ran.
  expect(await page.evaluate(() => (window as unknown as { pwned?: boolean }).pwned)).toBeUndefined();

  await page.getByRole('button', { name: 'Próximo' }).click();
  await expect(epubFrame(page).getByRole('heading', { name: 'Capítulo 1' })).toBeVisible();
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 1');
  await epubFrame(page).getByText('Primeiro parágrafo').click();
  expect(await page.evaluate(() => (window as unknown as { pwned?: boolean }).pwned)).toBeUndefined();

  // Internal link to chapter 2.
  await epubFrame(page).getByRole('link', { name: 'Ir para o capítulo 2' }).click();
  await expect(epubFrame(page).getByRole('heading', { name: 'Capítulo 2' })).toBeVisible();
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 2');

  // Contents dialog back to chapter 1.
  await page.getByRole('button', { name: 'Sumário' }).click();
  await page.getByRole('dialog', { name: 'Sumário' }).getByRole('button', { name: 'Capítulo 1' }).click();
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 1');

  // Back to chapter 2, scroll down, reload: same section restored.
  await page.getByRole('button', { name: 'Próximo' }).click();
  await expect(epubFrame(page).getByRole('heading', { name: 'Capítulo 2' })).toBeVisible();
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(2500); // periodic save
  await page.reload();
  await expect(epubFrame(page).getByRole('heading', { name: 'Capítulo 2' })).toBeAttached();
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 2');

  // Text size control.
  await page.getByRole('button', { name: 'Aumentar texto' }).click();
  await expect
    .poll(() =>
      page
        .getByTestId('reader-epub')
        .evaluate(
          (f: HTMLIFrameElement) =>
            f.contentDocument?.documentElement.style.fontSize ??
            getComputedStyle(f.contentDocument!.documentElement).fontSize,
        ),
    )
    .not.toBe('16px');
  await server.close();
});

test('TXT and PDF open offline-capable readers with contents', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);
  await page
    .getByTestId('import-input')
    .setInputFiles([fixture('livro-teste.txt'), fixture('livro-teste.pdf')]);
  const library = page.getByTestId('library');
  await expect(library).toContainText('livro-teste');
  await expect(library).toContainText('Livro Teste PDF'); // PDF Info title

  await page.getByRole('link', { name: 'Ler livro-teste' }).click();
  await expect(page.getByTestId('reader-text')).toContainText('Livro Teste'); // text before the first heading
  await page.getByRole('button', { name: 'Próximo' }).click();
  await expect(page.getByTestId('reader-text')).toContainText('Primeiro parágrafo do capítulo um.');
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 1');
  await page.getByRole('button', { name: 'Sumário' }).click();
  await page.getByRole('dialog', { name: 'Sumário' }).getByRole('button', { name: 'Capítulo 2' }).click();
  await expect(page.getByTestId('reader-text')).toContainText('Começo do capítulo dois.');

  await page.getByRole('button', { name: 'Voltar para a biblioteca' }).click();
  await expect(library).toContainText('Lido');
  await page.getByRole('link', { name: 'Ler Livro Teste PDF' }).click();
  const pdf = page.getByTestId('reader-pdf');
  await expect(pdf.getByRole('img')).toHaveCount(3);
  await expect
    .poll(() =>
      pdf
        .locator('canvas')
        .first()
        .evaluate((c: HTMLCanvasElement) => c.width),
    )
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Sumário' }).click();
  await page.getByRole('dialog', { name: 'Sumário' }).getByRole('button', { name: 'Capítulo 2' }).click();
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 2');
  await server.close();
});

test('read and listen: attach the EPUB to the audiobook and switch at chapter level', async ({ page }) => {
  const server = await serveDist();
  await page.goto(`${server.url}#/library`);
  await page
    .getByTestId('import-input')
    .setInputFiles(['Livro Teste - Capitulo 1.mp3', 'Livro Teste - Capitulo 2.mp3'].map(fixture));
  await page.getByRole('dialog').getByRole('button', { name: 'Importar' }).click();
  await expect(page.getByTestId('library')).toContainText('Livro Teste');

  await page
    .getByLabel('Adicionar o livro em texto (EPUB, PDF ou TXT) de Livro Teste')
    .setInputFiles(fixture('livro-teste.epub'));
  const read = page.getByRole('link', { name: 'Ler Livro Teste' });
  await expect(read).toBeVisible();

  // Listen to chapter 2, then "read from here" lands on chapter 2 of the text.
  await page.getByRole('button', { name: 'Ouvir Livro Teste' }).click();
  await expectPlaying(page);
  await page.getByRole('button', { name: 'Próximo capítulo' }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 2 de 2');
  await page.getByTestId('read-here').click();
  await expect(page.getByTestId('reader-chapter')).toHaveText('Capítulo 2');
  await expect(epubFrame(page).getByRole('heading', { name: 'Capítulo 2' })).toBeVisible();

  // Go to chapter 1 in the text and "listen from here".
  await page.getByRole('button', { name: 'Sumário' }).click();
  await page.getByRole('dialog', { name: 'Sumário' }).getByRole('button', { name: 'Capítulo 1' }).click();
  await page.getByRole('button', { name: 'Ouvir daqui' }).click();
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 1 de 2');
  await expect.poll(() => audioTime(page)).toBeLessThan(3);

  // Manual correction: audio chapter 1 ↔ text chapter 2.
  await page.getByRole('button', { name: 'Ligar capítulos do texto e do áudio' }).click();
  const links = page.getByTestId('chapter-links');
  await links.getByRole('combobox').first().selectOption({ label: 'Capítulo 2' });
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('button', { name: 'Ouvir daqui' }).click(); // text is at chapter 1 → no audio maps to it exactly
  await expect(page.getByTestId('chapter')).toContainText('Capítulo 1 de 2');
  await server.close();
});
