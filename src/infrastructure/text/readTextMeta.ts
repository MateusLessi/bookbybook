import type { TextMeta } from '../../application/importText';
import { DomainError } from '../../domain/errors';
import { sniffImage } from '../../domain/image';
import type { TextFormat } from '../../domain/textFormat';
import { EpubError, openEpub } from './epub';
import { isPasswordError, loadPdf } from './pdf';

/** Reads title/author/cover and checks the file can be opened (no DRM, not corrupt). */
export async function readTextMeta(file: Blob, format: TextFormat): Promise<TextMeta> {
  const name = file instanceof File ? file.name : '';
  if (format === 'epub') {
    try {
      const book = openEpub(new Uint8Array(await file.arrayBuffer()));
      const data = book.coverPath ? book.files.get(book.coverPath) : undefined;
      const mimeType = data ? sniffImage(data) : null;
      return { title: book.title, author: book.author, cover: data && mimeType ? { data, mimeType } : null };
    } catch (error) {
      if (error instanceof EpubError && error.message === 'drm') {
        throw new DomainError('drm-protected', 'EPUB com DRM.', name);
      }
      throw new DomainError('unsupported-text', 'EPUB inválido.', name);
    }
  }
  if (format === 'pdf') {
    try {
      const pdf = await withTimeout(loadPdf(new Uint8Array(await file.arrayBuffer())), 60_000);
      const { info } = (await pdf.doc.getMetadata()) as { info: { Title?: unknown; Author?: unknown } };
      await pdf.close();
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
      return { title: str(info.Title), author: str(info.Author), cover: null };
    } catch (error) {
      if (await isPasswordError(error)) throw new DomainError('drm-protected', 'PDF protegido.', name);
      throw new DomainError('unsupported-text', 'PDF inválido.', name);
    }
  }
  return { title: null, author: null, cover: null };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('timeout'));
    }, ms);
    promise.then(resolve, reject).finally(() => {
      clearTimeout(timer);
    });
  });
}
