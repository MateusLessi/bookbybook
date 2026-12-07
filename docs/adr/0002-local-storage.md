# ADR 0002 — Audio bytes in OPFS (fallback: Blob in IndexedDB); metadata in IndexedDB via Dexie

- Status: Accepted
- Date: 2026-12-07

## Context
Audiobooks are 100 MB–1 GB+. They must play offline, must not be loaded fully in RAM, and must not use LocalStorage or Base64.

## Decision
- Audio bytes: Origin Private File System, written by streaming `Blob.stream()` into `FileSystemFileHandle.createWritable()` (Chromium 86+, Safari/iOS 26+).
- Fallback when `createWritable` is unavailable (e.g. iOS 17–18): store the `Blob` in IndexedDB.
- Metadata, progress (and later the sync outbox): IndexedDB through Dexie 4, with versioned schema migrations.
- Each `AudioFile` records which backend holds its bytes.
- Playback reads a disk-backed `File`/`Blob` and plays it through a `blob:` URL.

## Alternatives considered
- Cache Storage: designed for HTTP responses; awkward for user files.
- OPFS via `createSyncAccessHandle()` in a worker: works on older Safari (15.2+), but needs a worker and manual chunking. Kept as a possible later improvement for iOS < 26.
- File System Access API (`showDirectoryPicker`) to reference files without copying: desktop Chromium only. Optional future enhancement for Windows.

## Consequences
- Validated in Chrome: a 173 MB MP3 imported in ~1.4 s and seeked near its end.
- Storage is best-effort; `navigator.storage.persist()` is requested after the first import and its status is shown to the user.
