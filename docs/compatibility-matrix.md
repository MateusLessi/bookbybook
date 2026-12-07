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
