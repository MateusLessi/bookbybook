import { bookProgress, totalDuration } from '../domain/chapters';
import { DomainError } from '../domain/errors';
import { MAX_COVER_BYTES, sniffImage } from '../domain/image';
import type {
  CoverStore,
  FileStore,
  LibraryRepository,
  PlaybackRepository,
  TextRepository,
} from '../domain/ports';
import type { LibraryItem, StorageBackend, WorkId } from '../domain/types';

export interface LibraryDeps {
  library: LibraryRepository;
  playback: PlaybackRepository;
  fileStoreFor: (backend: StorageBackend) => FileStore;
  covers: CoverStore;
  texts: TextRepository;
}

export type LibrarySort = 'recent' | 'title' | 'author' | 'progress';

/** Builds the library view: each work with its audio edition, progress and size. */
export async function listLibrary(
  deps: Pick<LibraryDeps, 'library' | 'playback' | 'texts'>,
): Promise<LibraryItem[]> {
  const works = await deps.library.listWorks();
  return Promise.all(
    works.map(async (work) => {
      const editions = await deps.library.editionsOf(work.id);
      const audioEdition = editions.find((e) => e.kind === 'audio') ?? null;
      const textEdition = editions.find((e) => e.kind === 'text') ?? null;
      const document = textEdition ? await deps.texts.documentOf(textEdition.id) : undefined;
      const reading = textEdition ? ((await deps.texts.getReading(textEdition.id)) ?? null) : null;
      const files = audioEdition ? await deps.library.filesOf(audioEdition.id) : [];
      const progress = audioEdition ? ((await deps.playback.get(audioEdition.id)) ?? null) : null;
      const found = progress ? files.findIndex((f) => f.id === progress.fileId) : -1;
      const currentChapter = Math.max(0, found);
      const fraction = progress?.completed
        ? 1
        : progress && found >= 0
          ? bookProgress(files, found, progress.positionSec)
          : 0;
      return {
        work,
        audioEdition,
        progress,
        totalSizeBytes: files.reduce((sum, f) => sum + f.sizeBytes, 0),
        chapterCount: files.length,
        currentChapter,
        fraction,
        totalDurationSec: totalDuration(files),
        textEdition,
        textFormat: document?.format ?? null,
        reading,
      };
    }),
  );
}

/** Most recently played first; never-played works fall back to import date. */
function lastActivity(item: LibraryItem): number {
  return item.progress?.updatedAt ?? item.work.createdAt;
}

export function sortLibrary(items: readonly LibraryItem[], sort: LibrarySort, locale: string): LibraryItem[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const copy = [...items];
  switch (sort) {
    case 'recent':
      return copy.sort((a, b) => lastActivity(b) - lastActivity(a));
    case 'title':
      return copy.sort((a, b) => collator.compare(a.work.title, b.work.title));
    case 'author':
      return copy.sort((a, b) => collator.compare(a.work.author ?? '￿', b.work.author ?? '￿'));
    case 'progress':
      return copy.sort((a, b) => b.fraction - a.fraction);
  }
}

export function filterLibrary(items: readonly LibraryItem[], query: string): LibraryItem[] {
  const q = normalize(query.trim());
  if (!q) return [...items];
  return items.filter((i) => normalize(`${i.work.title} ${i.work.author ?? ''}`).includes(q));
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Removes the audio bytes first, then the metadata (a crash leaves at worst metadata without bytes, which the UI reports). */
export async function deleteWork(workId: WorkId, deps: LibraryDeps): Promise<void> {
  const work = await deps.library.getWork(workId);
  if (work?.coverId) await deps.covers.remove(work.coverId);
  const editions = await deps.library.editionsOf(workId);
  for (const edition of editions) {
    const files = await deps.library.filesOf(edition.id);
    await Promise.all(files.map((f) => deps.fileStoreFor(f.storage).remove(f.id)));
    const document = edition.kind === 'text' ? await deps.texts.documentOf(edition.id) : undefined;
    if (document) await deps.fileStoreFor(document.storage).remove(document.id);
  }
  await deps.library.deleteWork(workId);
}

export interface WorkEdit {
  title: string;
  author: string;
  description: string;
  /** undefined = keep the current cover, null = remove it, Blob = replace it (already validated/resized). */
  cover?: Blob | null;
}

export const LIMITS = { title: 200, author: 200, description: 5000 } as const;

/**
 * Saves the user's edits to a work. Empty author/description become null.
 * The new cover is stored before the work points at it, and the old one is
 * removed only after, so a failure never leaves a work without its cover.
 */
export async function editWork(
  workId: WorkId,
  edit: WorkEdit,
  deps: Pick<LibraryDeps, 'library' | 'covers'> & { newId: () => string },
): Promise<void> {
  const work = await deps.library.getWork(workId);
  if (!work) return;
  const title = edit.title.replace(/\s+/g, ' ').trim().slice(0, LIMITS.title);
  if (!title) throw new DomainError('invalid-title', 'O título não pode ficar vazio.');
  const author = edit.author.replace(/\s+/g, ' ').trim().slice(0, LIMITS.author) || null;
  const description = edit.description.trim().slice(0, LIMITS.description) || null;

  let coverId = work.coverId;
  if (edit.cover !== undefined) {
    if (edit.cover) {
      const head = new Uint8Array(await edit.cover.slice(0, 16).arrayBuffer());
      const type = sniffImage(head);
      if (!type || edit.cover.size > MAX_COVER_BYTES) {
        throw new DomainError('unsupported-image', 'Use uma imagem JPEG, PNG ou WebP de até 10 MB.');
      }
      coverId = deps.newId();
      await deps.covers.put(coverId, new Blob([edit.cover], { type }));
    } else {
      coverId = null;
    }
  }
  try {
    await deps.library.updateWork(workId, { title, author, description, coverId });
  } catch (error) {
    if (coverId && coverId !== work.coverId) await deps.covers.remove(coverId).catch(() => undefined);
    throw error;
  }
  if (work.coverId && work.coverId !== coverId) await deps.covers.remove(work.coverId);
}
