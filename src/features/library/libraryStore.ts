import { create } from 'zustand';
import { container } from '../../app/container';
import { importAudiobook, type ImportOptions } from '../../application/importAudio';
import {
  deleteWork,
  editWork,
  listLibrary,
  type LibrarySort,
  type WorkEdit,
} from '../../application/library';
import { DomainError, type DomainErrorCode } from '../../domain/errors';
import type { LibraryItem, WorkId } from '../../domain/types';
import { probeDuration } from '../../infrastructure/audio/probeDuration';
import { readTags } from '../../infrastructure/metadata/readTags';
import { useBookmarks } from '../bookmarks/bookmarksStore';
import { forgetCoverUrl } from '../covers/coverUrls';
import { setMediaMetadata } from '../../infrastructure/audio/mediaSession';
import { mediaMetadataOf, usePlayer } from '../player/playerStore';
import { availableBytes, requestPersistentStorage } from '../../infrastructure/storage/storageStatus';

export interface ImportFailure {
  name: string;
  code: DomainErrorCode | 'generic';
}

export type ImportMode = 'one-book' | 'separate';

interface LibraryState {
  items: LibraryItem[];
  loaded: boolean;
  importing: boolean;
  /** Files waiting for the user to choose "one book" vs "separate books". */
  pendingImport: File[] | null;
  query: string;
  sort: LibrarySort;
  lastImport: { imported: number; failures: ImportFailure[] } | null;
  refresh: () => Promise<void>;
  /** Entry point for file inputs and drag-and-drop. Several files → ask how to group them. */
  requestImport: (files: readonly File[]) => void;
  confirmImport: (mode: ImportMode, title: string) => Promise<void>;
  cancelImport: () => void;
  remove: (workId: WorkId) => Promise<void>;
  /** Saves title/author/description/cover; keeps the open player in sync. */
  edit: (workId: WorkId, edit: WorkEdit) => Promise<void>;
  setQuery: (query: string) => void;
  setSort: (sort: LibrarySort) => void;
  dismissImportResult: () => void;
}

const deps = () => ({
  files: container.fileStore,
  library: container.library,
  clock: container.clock,
  newId: container.newId,
  fingerprint: container.fingerprint,
  covers: container.covers,
});
const options = (title?: string): ImportOptions => ({
  probeDuration,
  availableBytes,
  readTags,
  ...(title ? { title } : {}),
});

function failureOf(error: unknown, fallbackName: string): ImportFailure {
  if (!(error instanceof DomainError)) console.error(error);
  return error instanceof DomainError
    ? { name: error.fileName ?? fallbackName, code: error.code }
    : { name: fallbackName, code: 'generic' };
}

export const useLibrary = create<LibraryState>((set, get) => ({
  items: [],
  loaded: false,
  importing: false,
  pendingImport: null,
  query: '',
  sort: 'recent',
  lastImport: null,

  async refresh() {
    const items = await listLibrary(container);
    set({ items, loaded: true });
  },

  requestImport(files) {
    if (files.length === 0) return;
    if (files.length === 1) {
      void runImport(set, get, [[...files]]);
      return;
    }
    set({ pendingImport: [...files] });
  },

  async confirmImport(mode, title) {
    const files = get().pendingImport;
    set({ pendingImport: null });
    if (!files) return;
    await runImport(
      set,
      get,
      mode === 'one-book' ? [files] : files.map((f) => [f]),
      mode === 'one-book' ? title : undefined,
    );
  },

  cancelImport: () => set({ pendingImport: null }),

  async remove(workId) {
    const coverId = get().items.find((i) => i.work.id === workId)?.work.coverId ?? null;
    await deleteWork(workId, container);
    forgetCoverUrl(coverId);
    await get().refresh();
    await useBookmarks.getState().refresh();
  },

  async edit(workId, edit) {
    const before = get().items.find((i) => i.work.id === workId)?.work.coverId ?? null;
    await editWork(workId, edit, container);
    await get().refresh();
    await useBookmarks.getState().refresh();
    const updated = get().items.find((i) => i.work.id === workId);
    if (before && before !== updated?.work.coverId) forgetCoverUrl(before);
    const player = usePlayer.getState();
    if (updated && player.current?.work.id === workId) {
      usePlayer.setState({ current: { ...player.current, work: updated.work } });
      setMediaMetadata(await mediaMetadataOf(updated.work));
    }
  },

  setQuery: (query) => set({ query }),
  setSort: (sort) => set({ sort }),
  dismissImportResult: () => set({ lastImport: null }),
}));

type Set = (partial: Partial<LibraryState>) => void;
type Get = () => LibraryState;

async function runImport(set: Set, get: Get, groups: File[][], title?: string): Promise<void> {
  set({ importing: true, lastImport: null });
  let imported = 0;
  const failures: ImportFailure[] = [];
  for (const group of groups) {
    try {
      await importAudiobook(group, deps(), options(title));
      imported++;
    } catch (error) {
      failures.push(failureOf(error, group[0]?.name ?? ''));
    }
  }
  // Ask for persistent storage right after the user stored something valuable.
  if (imported > 0) await requestPersistentStorage();
  await get().refresh();
  const result = { imported, failures };
  set({ importing: false, lastImport: result });
  // Success needs no action: hide it after a few seconds. Errors stay until closed.
  if (failures.length === 0) {
    setTimeout(() => {
      if (get().lastImport === result) set({ lastImport: null });
    }, SUCCESS_TOAST_MS);
  }
}

const SUCCESS_TOAST_MS = 5_000;
