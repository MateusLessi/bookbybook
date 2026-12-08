import { detectAudioFormat, mimeTypeFor, SNIFF_BYTES, titleFromFileName } from '../domain/audioFormat';
import { commonTitle, naturalCompare } from '../domain/chapters';
import { DomainError } from '../domain/errors';
import type { Clock, CoverStore, FileStore, LibraryRepository } from '../domain/ports';
import { bookInfoFromTags, type AudioTags } from '../domain/tags';
import type { AudioFile, Edition, Work } from '../domain/types';

export interface ImportDeps {
  files: FileStore;
  library: LibraryRepository;
  clock: Clock;
  newId: () => string;
  fingerprint: (file: Blob) => Promise<string>;
  /** Where embedded covers are stored. Without it, covers are ignored. */
  covers?: CoverStore;
}

export interface ImportResult {
  work: Work;
  edition: Edition;
  files: AudioFile[];
}

export interface ImportOptions {
  /** Book title; defaults to one derived from the file names. */
  title?: string;
  /** Optional, best-effort duration probe (e.g. via HTMLMediaElement metadata). */
  probeDuration?: (file: Blob) => Promise<number | null>;
  /** Free space reported by the platform (quota − usage), or null when unknown. */
  availableBytes?: () => Promise<number | null>;
  /** Optional metadata reader (title, author, cover). Must never throw. */
  readTags?: (file: Blob) => Promise<AudioTags>;
}

/** Keep a safety margin: estimates are approximate and metadata also needs room. */
export const SPACE_MARGIN_BYTES = 50 * 1024 * 1024;

interface Validated {
  input: File;
  mimeType: string;
  fingerprint: string;
}

async function validate(input: File, deps: ImportDeps, seen: Set<string>): Promise<Validated> {
  if (input.size === 0) throw new DomainError('empty-file', `Arquivo vazio: ${input.name}`, input.name);
  const header = new Uint8Array(await input.slice(0, SNIFF_BYTES).arrayBuffer());
  const format = detectAudioFormat(header);
  if (!format)
    throw new DomainError('unsupported-format', `Formato não reconhecido: ${input.name}`, input.name);
  const fingerprint = await deps.fingerprint(input);
  if (seen.has(fingerprint) || (await deps.library.findFileByFingerprint(fingerprint))) {
    throw new DomainError('duplicate', `Já está na biblioteca: ${input.name}`, input.name);
  }
  seen.add(fingerprint);
  return { input, mimeType: mimeTypeFor(format), fingerprint };
}

/** Imports one audio file as a new work (a single-chapter book). */
export function importAudioFile(
  input: File,
  deps: ImportDeps,
  options: ImportOptions = {},
): Promise<ImportResult> {
  return importAudiobook([input], deps, options);
}

/**
 * Imports several files as ONE work whose audio edition has one chapter per
 * file, ordered by natural file-name order ("2" before "10").
 *
 * All-or-nothing: every file is validated before any byte is written, and if
 * storing fails midway the bytes already written are removed.
 */
export async function importAudiobook(
  inputs: readonly File[],
  deps: ImportDeps,
  options: ImportOptions = {},
): Promise<ImportResult> {
  const ordered = [...inputs].sort((a, b) => naturalCompare(a.name, b.name));
  const first = ordered[0];
  if (!first) throw new DomainError('empty-file', 'Nenhum arquivo selecionado.');
  const seen = new Set<string>();
  const validated: Validated[] = [];
  for (const input of ordered) validated.push(await validate(input, deps, seen));

  const needed = ordered.reduce((sum, f) => sum + f.size, 0);
  const available = options.availableBytes ? await options.availableBytes().catch(() => null) : null;
  if (available !== null && needed + SPACE_MARGIN_BYTES > available) {
    throw new DomainError('insufficient-space', `Faltam ${needed + SPACE_MARGIN_BYTES - available} bytes.`);
  }

  const now = deps.clock.now();
  const fromName = titleFromFileName(first.name);
  const tags = options.readTags ? await options.readTags(first) : null;
  const fromTags = tags ? bookInfoFromTags(tags, ordered.length) : { title: null, author: null };
  // Precedence: what the user typed > embedded tags > file names.
  const title =
    options.title?.trim() ||
    fromTags.title ||
    (ordered.length > 1 ? commonTitle(ordered.map((f) => f.name)) : null) ||
    fromName.title;
  const work: Work = {
    id: deps.newId(),
    title,
    // "Book - Chapter 1.mp3": with several files the first part is the title, not the author.
    author: fromTags.author ?? (ordered.length > 1 ? null : fromName.author),
    description: null,
    coverId: null,
    createdAt: now,
    updatedAt: now,
  };
  const edition: Edition = { id: deps.newId(), workId: work.id, kind: 'audio', createdAt: now };

  const files: AudioFile[] = [];
  try {
    for (const [index, v] of validated.entries()) {
      const file: AudioFile = {
        id: deps.newId(),
        editionId: edition.id,
        index,
        originalName: v.input.name,
        mimeType: v.mimeType,
        sizeBytes: v.input.size,
        fingerprint: v.fingerprint,
        storage: deps.files.backend,
        durationSec: options.probeDuration ? await options.probeDuration(v.input).catch(() => null) : null,
        createdAt: now,
      };
      // Bytes first, metadata last: a failure never leaves a book pointing to missing files.
      await deps.files.put(file.id, v.input);
      files.push(file);
    }
    if (tags?.cover && deps.covers) {
      const coverId = deps.newId();
      await deps.covers.put(coverId, new Blob([tags.cover.data as BlobPart], { type: tags.cover.mimeType }));
      work.coverId = coverId;
    }
    await deps.library.saveImport(work, edition, files);
  } catch (error) {
    await Promise.all(files.map((f) => deps.files.remove(f.id).catch(() => undefined)));
    if (work.coverId) await deps.covers?.remove(work.coverId).catch(() => undefined);
    throw error;
  }
  return { work, edition, files };
}
