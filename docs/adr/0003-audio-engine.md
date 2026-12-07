# ADR 0003 — HTMLMediaElement as the audio engine (no Web Audio in v1)

- Status: Accepted
- Date: 2026-12-07

## Decision
A single long-lived `HTMLAudioElement` behind the `AudioEngine` port, plus the Media Session API for OS controls.

## Rationale
- Streams from a `blob:` URL; Web Audio's `decodeAudioData()` would decode the whole book into PCM in memory.
- Background/lock-screen playback and OS media controls work with media elements.
- `playbackRate` + `preservesPitch` cover 0.5×–3× with pitch preservation.
- Reusing one element avoids losing iOS's user-gesture playback permission.

## Consequences
Features that need sample-level processing (silence skipping, EQ) are out of scope for v1 and would need a separate evaluation on iOS.
