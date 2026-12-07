import { detectAudioFormat, mimeTypeFor, SNIFF_BYTES, titleFromFileName } from '../domain/audioFormat';
import { DomainError } from '../domain/errors';
import type { Clock, FileStore, LibraryRepository } from '../domain/ports';
import type { AudioFile, Book } from '../domain/types';

export interface ImportDeps {
  files: FileStore;
  library: LibraryRepository;
  clock: Clock;
  newId: () => string;
  fingerprint: (file: Blob) => Promise<string>;
}

export interface ImportResult {
  book: Book;
  file: AudioFile;
}

/**
 * Imports one audio file as a new book. (Grouping multiple files into one book
 * is Phase 3; the data model already supports it.)
 */
export async function importAudioFile(input: File, deps: ImportDeps): Promise<ImportResult> {
  if (input.size === 0) throw new DomainError('empty-file', 'O arquivo está vazio.');

  const header = new Uint8Array(await input.slice(0, SNIFF_BYTES).arrayBuffer());
  const format = detectAudioFormat(header);
  if (!format) {
    throw new DomainError('unsupported-format', `Formato não reconhecido: ${input.name}`);
  }

  const fingerprint = await deps.fingerprint(input);
  const existing = await deps.library.findFileByFingerprint(fingerprint);
  if (existing) {
    throw new DomainError('duplicate', `“${input.name}” já está na biblioteca.`);
  }

  const now = deps.clock.now();
  const { title, author } = titleFromFileName(input.name);
  const book: Book = { id: deps.newId(), title, author, createdAt: now, updatedAt: now };
  const file: AudioFile = {
    id: deps.newId(),
    bookId: book.id,
    index: 0,
    originalName: input.name,
    mimeType: mimeTypeFor(format),
    sizeBytes: input.size,
    fingerprint,
    storage: deps.files.backend,
    durationSec: null,
    createdAt: now,
  };

  // Write bytes first, metadata second: if the copy fails (e.g. quota) we never
  // leave a book in the library pointing to a file that does not exist.
  await deps.files.put(file.id, input);
  try {
    await deps.library.saveBookWithFiles(book, [file]);
  } catch (error) {
    await deps.files.remove(file.id).catch(() => undefined);
    throw error;
  }
  return { book, file };
}
