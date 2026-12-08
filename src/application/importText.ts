import { titleFromFileName } from '../domain/audioFormat';
import { DomainError } from '../domain/errors';
import type { Clock, CoverStore, FileStore, LibraryRepository, TextRepository } from '../domain/ports';
import { detectTextFormat, mimeTypeForText, TEXT_SNIFF_BYTES, type TextFormat } from '../domain/textFormat';
import type { Edition, TextDocument, Work, WorkId } from '../domain/types';

export interface TextMeta {
  title: string | null;
  author: string | null;
  cover: { data: Uint8Array; mimeType: string } | null;
}

export interface ImportTextDeps {
  files: FileStore;
  library: LibraryRepository;
  texts: TextRepository;
  covers?: CoverStore;
  clock: Clock;
  newId: () => string;
  fingerprint: (file: Blob) => Promise<string>;
}

export interface ImportTextOptions {
  /** Attach to this work (e.g. the audiobook of the same book). Replaces its current text edition. */
  workId?: WorkId;
  /** Reads title/author/cover; throws DomainError('drm-protected'|'unsupported-text') for unusable files. */
  readMeta?: (file: Blob, format: TextFormat) => Promise<TextMeta>;
  availableBytes?: () => Promise<number | null>;
}

export const MAX_TEXT_BYTES = 300 * 1024 * 1024;

/**
 * Imports an EPUB, PDF or TXT the user owns, as a new work or as the text
 * edition of an existing work. Same guarantees as audio: content-validated,
 * deduplicated, bytes stored before metadata, rollback on failure.
 */
export async function importTextEdition(
  input: File,
  deps: ImportTextDeps,
  options: ImportTextOptions = {},
): Promise<{ work: Work; edition: Edition; document: TextDocument }> {
  if (input.size === 0) throw new DomainError('empty-file', `Arquivo vazio: ${input.name}`, input.name);
  if (input.size > MAX_TEXT_BYTES) {
    throw new DomainError('unsupported-text', `Arquivo grande demais: ${input.name}`, input.name);
  }
  const header = new Uint8Array(await input.slice(0, TEXT_SNIFF_BYTES).arrayBuffer());
  const format = detectTextFormat(header, input.name, input.type);
  if (!format)
    throw new DomainError('unsupported-text', `Formato não reconhecido: ${input.name}`, input.name);
  const fingerprint = await deps.fingerprint(input);
  if (await deps.texts.findDocumentByFingerprint(fingerprint)) {
    throw new DomainError('duplicate', `Já está na biblioteca: ${input.name}`, input.name);
  }
  const available = options.availableBytes ? await options.availableBytes().catch(() => null) : null;
  if (available !== null && input.size > available) {
    throw new DomainError('insufficient-space', 'Sem espaço para o arquivo.', input.name);
  }

  const meta = options.readMeta ? await options.readMeta(input, format) : null;
  const now = deps.clock.now();
  const existing = options.workId ? await deps.library.getWork(options.workId) : undefined;
  if (options.workId && !existing) throw new DomainError('file-missing', 'Livro não encontrado.');
  const previous = existing
    ? (await deps.library.editionsOf(existing.id)).find((e) => e.kind === 'text')
    : undefined;

  const fromName = titleFromFileName(input.name);
  const work: Work = existing ?? {
    id: deps.newId(),
    title: meta?.title ?? fromName.title,
    author: meta?.author ?? fromName.author,
    description: null,
    coverId: null,
    createdAt: now,
    updatedAt: now,
  };
  const edition: Edition = { id: deps.newId(), workId: work.id, kind: 'text', createdAt: now };
  const document: TextDocument = {
    id: deps.newId(),
    editionId: edition.id,
    format,
    originalName: input.name,
    mimeType: mimeTypeForText(format),
    sizeBytes: input.size,
    fingerprint,
    storage: deps.files.backend,
    createdAt: now,
  };

  let coverId: string | null = null;
  try {
    await deps.files.put(document.id, input);
    if (!existing && meta?.cover && deps.covers) {
      coverId = deps.newId();
      await deps.covers.put(coverId, new Blob([meta.cover.data as BlobPart], { type: meta.cover.mimeType }));
      work.coverId = coverId;
    }
    await deps.texts.saveTextImport(existing ? null : work, edition, document);
  } catch (error) {
    await deps.files.remove(document.id).catch(() => undefined);
    if (coverId) await deps.covers?.remove(coverId).catch(() => undefined);
    throw error;
  }

  if (previous) {
    // The new file replaces the old one: drop its bytes and records.
    const old = await deps.texts.documentOf(previous.id);
    await deps.texts.deleteTextEdition(previous);
    if (old) await deps.files.remove(old.id).catch(() => undefined);
  }
  return { work, edition, document };
}
