import { bookProgress, totalDuration } from '../domain/chapters';
import type { FileStore, LibraryRepository, PlaybackRepository } from '../domain/ports';
import type { LibraryItem, StorageBackend, WorkId } from '../domain/types';

export interface LibraryDeps {
  library: LibraryRepository;
  playback: PlaybackRepository;
  fileStoreFor: (backend: StorageBackend) => FileStore;
}

export type LibrarySort = 'recent' | 'title' | 'author' | 'progress';

/** Builds the library view: each work with its audio edition, progress and size. */
export async function listLibrary(deps: Pick<LibraryDeps, 'library' | 'playback'>): Promise<LibraryItem[]> {
  const works = await deps.library.listWorks();
  return Promise.all(
    works.map(async (work) => {
      const editions = await deps.library.editionsOf(work.id);
      const audioEdition = editions.find((e) => e.kind === 'audio') ?? null;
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
  const editions = await deps.library.editionsOf(workId);
  for (const edition of editions) {
    const files = await deps.library.filesOf(edition.id);
    await Promise.all(files.map((f) => deps.fileStoreFor(f.storage).remove(f.id)));
  }
  await deps.library.deleteWork(workId);
}
