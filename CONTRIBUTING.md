# Contributing to BookByBook

Thanks for your interest! BookByBook is an offline-first audiobook player for files people already own.

## Ground rules

- **Never commit audio or ebook files you do not have the right to share.** Tests use synthetic tones (`npm run fixtures`).
- No DRM circumvention, no features that download copyrighted content.
- Keep the app fully usable offline and without an account.

## Getting started

```bash
npm install
npm run dev
```

Before opening a pull request:

```bash
npm run lint
npm run typecheck
npm test
npm run test:e2e   # needs `npx playwright install chromium` (or PW_CHANNEL=chrome)
```

## Architecture in one minute

- `src/domain` — types, pure rules and ports (interfaces). No React, Dexie or DOM. Enforced by ESLint.
- `src/application` — use cases (import, player controller, library queries).
- `src/infrastructure` — adapters: Dexie/IndexedDB, OPFS, HTMLAudioElement, Media Session.
- `src/features` — UI by feature (screens, Zustand stores).
- `src/app` — shell, router, composition root (`container.ts`).

Decisions are recorded in [`docs/adr`](docs/adr). If your change alters one, add or update an ADR.

## Database changes

Never edit an existing `version()` in `src/infrastructure/db/database.ts`. Add a new version with an `upgrade()` and a test in `tests/integration/migrations.test.ts`.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `ci:`, `chore:`.
- Small, focused pull requests. Fill in the PR template, including which devices you tested on.

## Translations

UI strings live in `src/i18n`. `pt-BR.ts` is the source; other languages must define every key (TypeScript enforces it) and keep the same `{placeholders}` (a unit test enforces it).
