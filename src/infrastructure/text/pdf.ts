import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * pdf.js (Mozilla) loaded on demand: the ~1.8 MB library and worker are only
 * downloaded the first time a PDF is opened (and then cached for offline use).
 */
export interface OpenPdf {
  doc: PDFDocumentProxy;
  close: () => Promise<void>;
}

export async function loadPdf(data: Uint8Array): Promise<OpenPdf> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data, enableXfa: false });
  const doc = await task.promise;
  return { doc, close: () => task.destroy() };
}

export async function isPasswordError(error: unknown): Promise<boolean> {
  const pdfjs = await import('pdfjs-dist');
  return error instanceof pdfjs.PasswordException;
}
