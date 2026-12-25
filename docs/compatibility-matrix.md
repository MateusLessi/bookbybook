# Compatibility matrix

Only results actually executed are recorded. "—" means not tested yet.

| Scenario | Chrome (Linux, headless, automated) | Safari iOS (iPhone 11) | Chrome Android (Galaxy Tab S8+) | Chrome Windows | Edge Windows |
|---|---|---|---|---|---|
| Import MP3 (360 KB) | ✅ 2026-12-07 | — | — | — | — |
| Import MP3 (173 MB) into OPFS | ✅ 2026-12-07 (~1.4 s) | — | — | — | — |
| Play / pause / skip | ✅ 2026-12-07 | — | — | — | — |
| Progress saved every ≤5 s while playing | ✅ 2026-12-07 | — | — | — | — |
| Reload with server stopped → app opens, resumes | ✅ 2026-12-07 | — | — | — | — |
| Install as app | not applicable (headless) | — | — | — | — |
| Background / locked-screen playback | not testable headless | — | — | — | — |
| Lock-screen controls after 1 min paused | not testable headless | — | — | — | — |
| Bluetooth headset buttons | not testable headless | — | — | — | — |
| `storage.persist()` granted | — | — | — | — | — |
| Tags and cover from MP3 (ID3v2.3/2.4) and M4B | ✅ 2026-12-08 | — | — | — | — |
| Cover as lock-screen artwork | not testable headless (metadata set ✅) | — | — | — | — |
| Edit book, choose cover image | ✅ 2026-12-08 | — | — | — | — |
| Bookmarks: create, search, jump, export Markdown | ✅ 2026-12-08 (download) | — (share sheet) | — (share sheet) | — | — |
| Sleep timer (minutes, end of chapter) | ✅ 2026-12-08 (controlled clock) | — | — | — | — |
| Sleep timer with screen locked | not testable headless | — | — | — | — |
| EPUB reader (scripts blocked, links, contents, position) | ✅ 2026-12-08 | — | — | — | — |
| TXT and PDF readers | ✅ 2026-12-08 | — | — | — | — |
| Read here / listen here (chapter level) | ✅ 2026-12-08 | — | — | — | — |
| Large PDF (hundreds of pages) memory | not tested | — | — | — | — |
| Sync: sign in, progress to another device, "go there" prompt (fake Supabase) | ✅ 2026-12-25 | — | — | — | — |
| Sync with the real Supabase project | not tested (needs the project) | — | — | — | — |
