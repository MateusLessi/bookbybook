# ADR 0005 — Read and listen to the same book (Work → Editions)

- Status: Accepted. Implemented in Phase 3.5 (2026-12-08), chapter-level sync; Media Overlays and word-level sync not yet.
- Date: 2026-12-07

## Context
Users may own both the audiobook and the ebook of the same title and want to switch between reading and listening, or do both at once. BookByBook never distributes books or audio; it only opens files the user already has.

## Decision
- Introduce a logical **Work** with one or more **Editions** (`audio`, `text`), each with its own files and reading/listening position. The current `Book` becomes the audio edition of a Work. Do this model change in Phase 1, while the schema is still cheap to change.
- Text formats: EPUB, PDF, TXT, rendered offline in the browser from OPFS. Proprietary/DRM formats (e.g. AZW/KFX, Adobe DRM) are out of scope: opening them would require breaking DRM.
- Sync between text and audio, in increasing order of difficulty:
  1. Chapter level: match chapters automatically (titles/order) with manual correction by the user.
  2. EPUB 3 Media Overlays (SMIL) when the EPUB already ships aligned audio.
  3. Word level via local speech recognition + forced alignment: experimental (Phase 7); likely too slow on iPhone 11.
- Rendering libraries are chosen in Phase 3.5 after checking maintenance status, bundle size and offline behaviour.

## Consequences
- Position mapping between editions is its own entity (`EditionLink` with chapter anchors), synced like bookmarks.
- Phase numbering after 3 shifts release versions by one (sync becomes v0.4.0).

## Implementation (Phase 3.5, 2026-12-08)

- **Storage**: a text edition has one `TextDocument` (EPUB/PDF/TXT) stored like audio (OPFS, IndexedDB fallback), validated by content and deduplicated by fingerprint. Schema v4 adds `documents`, `readingStates` and `chapterLinks` (manual corrections only; the automatic mapping is recomputed).
- **Position**: `{ section, offset }`, where a section is an EPUB spine item, a PDF page or a TXT chapter and `offset` the fraction scrolled inside it. Saved every 2 s while reading (with a trailing save) and when the app is hidden.
- **EPUB**: in-house reader (fflate for unzip, ~8 KB gzip) instead of epub.js (no release since 2023) or foliate-js (its iframes allow scripts). Each spine item is sanitised (scripts, forms, frames, event handlers and `javascript:` URLs removed; resources rewritten to blob URLs; remote URLs dropped) and shown in an `<iframe sandbox="allow-same-origin">` without `allow-scripts`, under the app CSP. Links are handled by the app. EPUBs whose content is encrypted (DRM) are refused; font obfuscation is accepted.
- **PDF**: pdf.js (Mozilla, Apache-2.0), loaded only when a PDF is opened and precached for offline use. Pages are canvases rendered near the viewport only. No text layer yet (no text selection or screen-reader text in PDFs).
- **TXT**: UTF-8 or Windows-1252; chapters detected from heading lines ("Capítulo", "Chapter", "Parte", "Prólogo"…).
- **Mapping**: same chapter count → by order; else by chapter number in the titles; else proportional. The user can correct each audio chapter. A single-file audiobook switches by book percentage and the UI says it is approximate.
