# ADR 0006 — UI foundation: Tailwind tokens, Zustand, in-house i18n and hash routing

- Status: Accepted
- Date: 2026-12-07

## Decision
- **Styling:** Tailwind CSS 4 with semantic design tokens (`bg`, `surface`, `ink`, `accent`, `progress`, …) defined as CSS variables and switched by a `.dark` class. Components never use raw brand hex values.
- **State:** Zustand stores per feature (`library`, `player`, `settings`). Stores are thin: business rules stay in `src/application` (`PlayerController`, `listLibrary`, `importAudioFile`), which have no React dependency and are unit-tested with fakes.
- **i18n:** a typed dictionary per language plus `{placeholder}` interpolation (~20 lines). `pt-BR` is the source; TypeScript forces every language to define every key and a unit test checks placeholders match.
- **Routing:** hash routes (`#/library`, `#/storage`, `#/settings`) via `useSyncExternalStore`.
- **Responsive layout:** decided in JS with `matchMedia` (not only CSS) so each viewport mounts exactly one player UI: phone = top bar + bottom navigation + mini player + full-screen `<dialog>`; tablet portrait = side navigation + mini player; ≥ 1024 px = side navigation + library + player side by side.
- **Settings storage:** IndexedDB (`settings` table). Only the theme is mirrored in `localStorage` (a few bytes) to avoid a flash of the wrong theme on start-up.

## Alternatives rejected (for now)
- i18next / FormatJS: powerful (ICU plurals) but unnecessary for two languages and short strings. Revisit if many languages or complex plurals appear.
- React Router / TanStack Router: three screens do not justify a router dependency; hash routing also works on GitHub Pages without server rewrites.

## Consequences
Fewer dependencies and a smaller bundle. Deep links are hash-based (`/bookbybook/#/settings`).
