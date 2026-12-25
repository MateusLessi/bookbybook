# ADR 0004 — Optional sync: state records + server sequence cursor + hybrid logical clocks

- Status: Accepted (implemented in Phase 4)
- Date: 2026-12-07, revised 2026-12-25

## Decision
- Local IndexedDB stays the source of truth. Sync is optional and off until the user signs in; the app works fully without it.
- **What syncs:** where you stopped (audio and text), playback speed, finished flag, bookmarks and notes, edited title/author/description. **Never** audio files, book files or covers.
- **State records, not an operation log.** Each synced thing is one record `{kind, key, hlc, deleted, data}`. A local change only marks the record (`markLocal`); its data is read at push time, so a position saved every 5 s while listening becomes a single push. This replaced the outbox of operations proposed in Phase 0: the synced data is small and per-record last-writer-wins is all the merge rules need.
- **Ordering:** Hybrid Logical Clock (wall time + counter + device id), encoded as a sortable string. Robust to clock skew; remote clocks more than a day ahead are ignored.
- **Merge:** last writer (highest HLC) wins per record, enforced on the server too (`push_records` only replaces a row with a higher HLC). Deleted bookmarks are tombstones. Deleting a book on one device never deletes it elsewhere.
- **Identity across devices:** books are matched by file fingerprint (first audio file, or the text file when there is no audio). Records for books not on this device are kept and applied after the book is imported.
- **Pull:** `server_seq > cursor` (a server sequence, never timestamps). Rows written in the last 5 s are left for the next pull so a still-committing transaction with a lower sequence is not skipped.
- **First sign-in:** existing local data is offered with an HLC equal to the time it was changed, so an old position on one device never beats a newer one already synced.
- **Progress conflicts:** remote progress for the book open in the player is never applied silently; if it differs by more than 30 s (or is in another chapter) the user is asked "Go there / Stay here". Reading positions for the open text are not overwritten.
- **Backend:** Supabase (Postgres + Auth + Row Level Security `user_id = auth.uid()`), behind the `SyncTransport` port. Schema and functions: `supabase/migrations/0001_sync.sql`. The client library is loaded only when sync is configured and used.
- **Sign-in:** e-mail and password. E-mail links open Safari instead of the installed iPhone app, and new free Supabase projects (since June 2026) cannot edit e-mail templates to send one-time codes.

## Consequences
- Supabase Free pauses projects after about a week without activity; the app keeps working offline and sync resumes when the project is restored in the dashboard.
- Only the publishable key is shipped in the client. It is public by design; Row Level Security and the SQL functions decide what it can do. The secret key is never used by the app.
- Per-record LWW can lose a concurrent edit of the same record (e.g. two devices renaming the same book within the same sync interval). Acceptable for a single-user app.
