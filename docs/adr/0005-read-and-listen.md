# ADR 0005 — Read and listen to the same book (Work → Editions)

- Status: Accepted (scope), Proposed (design). Scheduled as Phase 3.5, right after the audio MVP and Phase 3.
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
