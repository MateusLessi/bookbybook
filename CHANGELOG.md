# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Phase 4: optional sync between devices with Supabase (free plan). Where you stopped (audio and text), speed, bookmarks and edited titles sync; audio and book files never do. Hybrid logical clocks with last-writer-wins per record, books matched by file fingerprint, asks before jumping when another device is somewhere else in the open book. E-mail and password sign-in; setup guide in docs/sync-setup.md. IndexedDB schema v5.
- Phase 3.5: read and listen. Import EPUB/PDF/TXT (new book or attached to an audiobook), offline reader with contents, text size and saved position; chapter-level switch between reading and listening with automatic matching and manual correction. IndexedDB schema v4.
- Phase 3: embedded metadata (ID3v2.3/2.4, MP4 iTunes atoms) for title, author and cover, with covers shown in the library, player and lock-screen artwork; edit title, author, description and cover; bookmarks with notes, search and Markdown export; sleep timer (minutes of listening or end of chapter).
- IndexedDB schema v3 (covers and bookmarks tables) with migration test.
- Phase 2 (MVP): multi-file audiobooks — importing several files asks whether they are one book (chapters in natural file-name order, suggested title) or separate books; chapter list, previous/next chapter (also from headset/lock-screen track buttons on multi-chapter books), automatic continuation to the next chapter, whole-book progress.
- Free-space check before importing; all-or-nothing import with rollback.
- iPhone install guide shown in Safari tabs; in-app delete confirmation dialog.
- Phase 1 foundation: responsive shell (bottom navigation, side navigation, mini player, full-screen player, side-by-side player on wide screens), library search and sort, storage screen, settings (theme, language, skip intervals, default speed), pt-BR/en i18n, keyboard shortcuts, drag-and-drop import.
- Design tokens from the BookByBook brand (Tailwind CSS 4), light and dark themes.
- Work → Edition data model with an IndexedDB migration from the Phase 0 schema (ADR 0005).
- ESLint (strict, type-checked, layer boundaries), Prettier, Dependabot, issue/PR templates, CONTRIBUTING and SECURITY.
- GitHub Pages deployment.
- Phase 0 proof of concept: MP3/M4A import with content validation, OPFS storage with IndexedDB fallback, playback with Media Session, periodic progress persistence, offline resume.
- Phase 0 analysis (pt-BR) and ADRs 0001–0004.
