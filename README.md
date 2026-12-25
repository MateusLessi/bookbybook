<p align="center"><img src="docs/brand/logo.png" alt="BookByBook logo" width="160" /></p>

# BookByBook

**An offline-first, local-first audiobook player for the files you already own.**
Install it as a PWA on iOS, Android and desktop, listen without a connection, and (optionally) continue on another device right where you stopped. No subscription, no uploads of your audio.

> **Status: Phase 4 — optional sync.** Audiobooks with chapters, bookmarks, read-along with your own EPUB/PDF/TXT, and optional sync of progress between devices. Not yet validated on all physical devices (see the compatibility matrix).
>
> **Try it:** https://mateuslessi.github.io/bookbybook/ (install it as an app; your files stay on your device).

## Features (current)

- Imports MP3/M4A/M4B files, validated by content (magic bytes), with duplicate detection and a free-space check.
- Multi-file audiobooks: several files become one book with chapters (natural order), chapter navigation and automatic continuation.
- Stores audio in the Origin Private File System by streaming (falls back to Blob in IndexedDB).
- Plays through `HTMLAudioElement` with ±15/30 s, speed 0.5×–3× (pitch preserved), Media Session controls.
- Saves progress every 5 s while playing and on pause/seek/rate change/page hide; resumes 2 s before the saved position.
- Works offline after the first visit (service worker precaches the app shell).
- Shows storage backend, persistence status, usage/quota and size per book.
- Responsive layout: bottom navigation and full-screen player on phones, side navigation on tablets, library and player side by side on wide screens.
- Search and sort (recent, title, author, progress); light/dark/automatic theme; Portuguese (Brazil) and English.
- Keyboard shortcuts on desktop (Space, ←, →) and drag-and-drop import.
- Reads title, author and cover embedded in the files (ID3v2.3/2.4 for MP3, iTunes atoms for M4A/M4B); covers appear in the library, the player and the lock screen.
- Edit a book's title, author, description and cover (a chosen image is re-encoded on the device to at most 800 px, which also strips EXIF/GPS data).
- Bookmarks with notes: add from the player at the current chapter/position, search (case- and accent-insensitive), tap to jump, export as Markdown (share sheet on phones and tablets, download on computers).
- Read and listen: import EPUB, PDF or TXT files you own (no DRM), as a new book or attached to an audiobook. The reader saves your position, has contents and text size, and "Read from here" / "Listen from here" switch between text and audio at chapter level (automatic matching with manual correction).
- Optional sync between devices (Supabase free plan, e-mail and password): where you stopped, speed, bookmarks and edited titles. Audio and book files never leave the device. If another device stopped elsewhere in the book you have open, the app asks before moving. Setup: [`docs/sync-setup.md`](docs/sync-setup.md).
- Sleep timer: 5–60 minutes of listening time or end of chapter; fades out the volume where the platform allows it.

## Architecture

```mermaid
flowchart LR
  UI[React UI] --> APP[Application use cases]
  APP --> DOMAIN[Domain rules + ports]
  DOMAIN -. implemented by .-> INFRA[Dexie/IndexedDB · OPFS · HTMLAudioElement · Media Session]
  SW[Service Worker] -. offline app shell .-> UI
```

Business rules (`src/domain`, `src/application`) do not depend on React, Dexie, OPFS or the DOM. See [`docs/adr`](docs/adr) for decisions and [`docs/pt-BR/fase-0-analise.md`](docs/pt-BR/fase-0-analise.md) (Portuguese) for the full Phase 0 analysis: feasibility per device, iOS limits, data model, storage and sync strategy, risks and backlog.

## Tech stack

React 19 · TypeScript (strict) · Vite 8 · Tailwind CSS 4 · Zustand · Dexie 4 (IndexedDB) · Origin Private File System · vite-plugin-pwa (Workbox) · Vitest · Playwright · GitHub Actions · GitHub Pages.

## Getting started

Requirements: Node.js 22+.

```bash
npm install
npm run dev          # development server
npm run build        # type-check + production build (with service worker)
npm run preview      # serve the production build on http://localhost:4173
npm run lint         # ESLint (strict type-checked rules + layer boundaries)
npm run format       # Prettier
```

Offline behaviour only exists in the production build (`build` + `preview`).

## Deploy

Every push to `main` builds with `BASE_PATH=/bookbybook/` and publishes to GitHub Pages (`.github/workflows/deploy.yml`). One-time setup: **Settings → Pages → Source: GitHub Actions**. HTTPS is required for the service worker, and GitHub Pages provides it.

## Tests

```bash
npm test             # unit + integration (Vitest, fake-indexeddb)
npx playwright install chromium
npm run test:e2e     # builds, then runs Playwright E2E
# or, with a locally installed Google Chrome:
PW_CHANNEL=chrome npm run test:e2e
```

The E2E suite imports a synthetic MP3, plays it, pauses, **stops the HTTP server**, reloads offline and checks that playback resumes from the saved position. A second test checks progress is persisted periodically without relying on pause/unload events. A third imports a generated ~170 MB file (needs `ffmpeg`) and seeks near its end.

Test audio is synthetic (generated sine tones). Never commit personal audiobooks.

## Known limitations

- Not yet validated on physical devices (iPhone, Android tablet, Windows). See the compatibility checklist in the Phase 0 analysis.
- Duplicate detection uses a fast fingerprint (size + first and last 1 MiB), not a full SHA-256.
- Chapters embedded inside a single M4B file are not read yet: a single M4B plays as one long chapter. Statistics are planned for a later phase.
- Tag reading covers the common frames only (title, artist, album artist, album, front cover); ID3v2.2 and compressed/encrypted frames are ignored.
- PDF pages are drawn as images: no text selection, search or screen-reader text yet. Fonts not embedded in a PDF use system fallbacks; JPEG 2000 images may not render.
- EPUB is shown one chapter file at a time in scroll mode (no pagination); fixed-layout EPUBs and EPUB 3 Media Overlays are not supported yet. Text-audio sync is per chapter, not per sentence.
- Sync needs the same files imported on each device (books are matched by content). Concurrent edits of the same item on two devices keep the latest one. Free Supabase projects pause after about a week without use. There is no in-app password reset yet.
- The sync E2E test runs against a fake Supabase; the real service is tested by hand.
- iOS does not allow web apps to change the volume, so the sleep timer pauses without fading out there.

## Roadmap

Phase 1 foundation → Phase 2 MVP → Phase 3 chapters/metadata/bookmarks → Phase 3.5 read-along (open your own EPUB/PDF/TXT and switch between reading and listening at chapter level) → Phase 4 optional sync (Supabase) → Phase 5 statistics → Phase 6 v1.0.

## Third-party software

- [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0) renders PDFs; [fflate](https://github.com/101arrowz/fflate) (MIT) unzips EPUBs.

## License

[MIT](LICENSE)
