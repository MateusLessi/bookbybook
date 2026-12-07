import { DomainError } from '../../domain/errors';
import type { FileStore } from '../../domain/ports';

const DIRECTORY = 'audio';

/**
 * Stores audio in the Origin Private File System.
 *
 * Writes stream the source file in chunks (Blob.stream() -> createWritable()),
 * so a 1 GB audiobook is never fully loaded in RAM. Reads return a disk-backed
 * File that HTMLMediaElement consumes through a blob: URL with range access.
 *
 * Requires FileSystemFileHandle.createWritable() on the main thread:
 * Chromium 86+, Safari/iOS 26+. See isOpfsWritableSupported().
 */
export class OpfsFileStore implements FileStore {
  readonly backend = 'opfs' as const;

  private async dir(): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle(DIRECTORY, { create: true });
  }

  async put(id: string, file: Blob): Promise<void> {
    const dir = await this.dir();
    const handle = await dir.getFileHandle(id, { create: true });
    const writable = await handle.createWritable();
    try {
      // pipeTo closes the writable on success, committing the file atomically.
      await file.stream().pipeTo(writable);
    } catch (error) {
      await dir.removeEntry(id).catch(() => undefined);
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        throw new DomainError('storage-full', 'Não há espaço suficiente no dispositivo para este arquivo.');
      }
      throw error;
    }
  }

  async get(id: string): Promise<Blob | null> {
    try {
      const handle = await (await this.dir()).getFileHandle(id);
      return await handle.getFile();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return null;
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    await (await this.dir()).removeEntry(id).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
    });
  }
}

export function isOpfsWritableSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    // `storage` is typed as always present, but it is missing in older/insecure contexts.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype
  );
}
