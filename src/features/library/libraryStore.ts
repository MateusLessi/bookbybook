import { create } from 'zustand';
import { container } from '../../app/container';
import { importAudioFile } from '../../application/importAudio';
import { deleteWork, listLibrary, type LibrarySort } from '../../application/library';
import { DomainError } from '../../domain/errors';
import type { LibraryItem, WorkId } from '../../domain/types';
import { requestPersistentStorage } from '../../infrastructure/storage/storageStatus';

export interface ImportFailure {
  name: string;
  code: DomainError['code'] | 'generic';
}

interface LibraryState {
  items: LibraryItem[];
  loaded: boolean;
  importing: boolean;
  query: string;
  sort: LibrarySort;
  lastImport: { imported: number; failures: ImportFailure[] } | null;
  refresh: () => Promise<void>;
  importFiles: (files: readonly File[]) => Promise<void>;
  remove: (workId: WorkId) => Promise<void>;
  setQuery: (query: string) => void;
  setSort: (sort: LibrarySort) => void;
  dismissImportResult: () => void;
}

export const useLibrary = create<LibraryState>((set, get) => ({
  items: [],
  loaded: false,
  importing: false,
  query: '',
  sort: 'recent',
  lastImport: null,

  async refresh() {
    const items = await listLibrary(container);
    set({ items, loaded: true });
  },

  async importFiles(files) {
    set({ importing: true, lastImport: null });
    let imported = 0;
    const failures: ImportFailure[] = [];
    for (const file of files) {
      try {
        await importAudioFile(file, {
          files: container.fileStore,
          library: container.library,
          clock: container.clock,
          newId: container.newId,
          fingerprint: container.fingerprint,
        });
        imported++;
      } catch (error) {
        if (!(error instanceof DomainError)) console.error(error);
        failures.push({ name: file.name, code: error instanceof DomainError ? error.code : 'generic' });
      }
    }
    // Ask for persistent storage right after the user stored something valuable.
    if (imported > 0) await requestPersistentStorage();
    await get().refresh();
    set({ importing: false, lastImport: { imported, failures } });
  },

  async remove(workId) {
    await deleteWork(workId, container);
    await get().refresh();
  },

  setQuery: (query) => set({ query }),
  setSort: (sort) => set({ sort }),
  dismissImportResult: () => set({ lastImport: null }),
}));
