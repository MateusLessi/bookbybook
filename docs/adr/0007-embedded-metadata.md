# ADR 0007 — Reading embedded metadata with small in-house parsers

- Status: accepted
- Date: 2026-12-08

## Context

Phase 3 shows the title, author and cover that audiobook files already carry:
ID3v2 tags in MP3 and iTunes-style atoms (`moov/udta/meta/ilst`) in M4A/M4B.
Libraries such as `music-metadata` cover many more formats, but add tens of
kilobytes to the bundle, pull in several dependencies and parse far more than
we need. The project rules ask to avoid unnecessary dependencies.

## Decision

Write two small readers (`src/infrastructure/metadata/id3.ts`, `mp4.ts`) that
read only what the app uses: title, artist, album artist, album and the front
cover. They read just the tag/atom bytes with `Blob.slice`, never the audio.

The files are untrusted input, so:

- every length is bounds-checked and reading stops at the first inconsistency;
- tags larger than 16 MB are ignored;
- images are accepted only when their content is JPEG, PNG or WebP (magic
  bytes), whatever MIME type the tag declares; SVG is never accepted;
- the reader never throws: malformed metadata means empty tags.

Covers the user picks are re-encoded with a canvas (max 800 px, JPEG), which
also removes EXIF metadata such as GPS location.

## Consequences

- Tested against synthetic files made by ffmpeg (`scripts/make-tagged-fixtures.mjs`)
  and hand-built edge cases.
- Not supported: ID3v2.2, compressed/encrypted ID3 frames, Vorbis comments
  (no OGG/FLAC support anyway), chapter lists inside M4B (`chpl` / QuickTime
  chapter track). Adding M4B chapters needs a model change (chapters as ranges
  of one file) and is left for a later step.
- If future formats (EPUB in Phase 3.5) need richer parsing, revisit this.
