# Security Policy

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through
[GitHub Security Advisories](https://github.com/MateusLessi/bookbybook/security/advisories/new).
You should get an answer within 7 days.

## Scope and design

- All audio and library data stay on the user's device (OPFS / IndexedDB). There is no server in the current version.
- A Content Security Policy is applied to production builds (`vite.config.ts`); `frame-ancestors` must be set as an HTTP header by the host.
- Imported files are validated by content (magic bytes), not by extension or MIME type.
- Dependencies are monitored by Dependabot and `npm audit`.

## Supported versions

Only the latest release on `main` receives fixes.
