# ADR 0004 — Offline-first sync: outbox + server sequence cursor + hybrid logical clocks

- Status: Proposed (implementation in Phase 4)
- Date: 2026-12-07

## Decision
- Local IndexedDB is the source of truth; every local write also appends an operation to a persistent outbox in the same transaction.
- Push: idempotent batches keyed by client-generated `opId`. Pull: `where server_seq > cursor` (server-assigned sequence; never wall-clock timestamps).
- Ordering of concurrent edits: Hybrid Logical Clock (physical time + counter + deviceId), robust to clock skew.
- Merge rules per entity: per-field LWW (metadata, settings), set union + tombstones (bookmarks, notes), immutable union by UUID (listening sessions → statistics never double count).
- Playback progress: latest HLC wins (never "max position"); if the winner comes from another device and differs by more than ~30 s, the UI asks the user before jumping.
- Audio files are never uploaded in v1. Books are matched across devices by file fingerprint.
- Backend: Supabase (Postgres + Auth + RLS `user_id = auth.uid()`), behind a `SyncEngine` port. Sync is optional.

## Consequences
- Supabase Free pauses projects after ~7 days of low activity; the app keeps working fully offline and sync resumes when the project is restored.
