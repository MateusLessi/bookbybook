import type { AudioEngine } from '../../domain/ports';

export interface MediaMetadataInfo {
  title: string;
  artist: string | null;
  /** Cover shown on the lock screen / notification. blob: URLs work in Chromium and Safari. */
  artwork: { src: string; type?: string; sizes?: string };
}

export interface MediaSessionInfo extends MediaMetadataInfo {
  skipBackSec: number;
  skipForwardSec: number;
  onPreviousTrack?: () => void;
  onNextTrack?: () => void;
}

/**
 * Connects the engine to the OS media controls (lock screen, notification,
 * Bluetooth headset buttons) via the Media Session API. Every call is guarded:
 * support for individual actions varies per platform and unsupported actions
 * throw a TypeError from setActionHandler().
 */
export function bindMediaSession(engine: AudioEngine, info: MediaSessionInfo): () => void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return () => undefined;
  const session = navigator.mediaSession;

  setMediaMetadata(info);

  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => void engine.play()],
    ['pause', () => engine.pause()],
    ['seekbackward', (d) => engine.seek(engine.snapshot().positionSec - (d.seekOffset ?? info.skipBackSec))],
    [
      'seekforward',
      (d) => engine.seek(engine.snapshot().positionSec + (d.seekOffset ?? info.skipForwardSec)),
    ],
    ['seekto', (d) => d.seekTime !== undefined && engine.seek(d.seekTime)],
  ];
  // Headset double/triple-press and lock-screen track buttons → chapters.
  if (info.onPreviousTrack) handlers.push(['previoustrack', info.onPreviousTrack]);
  if (info.onNextTrack) handlers.push(['nexttrack', info.onNextTrack]);
  for (const [action, handler] of handlers) {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // Action not supported on this platform: ignore.
    }
  }

  const syncPosition = () => {
    const s = engine.snapshot();
    session.playbackState = s.playing ? 'playing' : 'paused';
    if (s.durationSec === null || !('setPositionState' in session)) return;
    try {
      session.setPositionState({
        duration: s.durationSec,
        position: Math.min(s.positionSec, s.durationSec),
        playbackRate: s.playbackRate,
      });
    } catch {
      // Invalid intermediate states (e.g. during load) are ignored.
    }
  };
  const offs = (['play', 'pause', 'seeked', 'ratechange', 'loadedmetadata'] as const).map((e) =>
    engine.on(e, syncPosition),
  );
  syncPosition();

  return () => {
    offs.forEach((off) => off());
    for (const [action] of handlers) {
      try {
        session.setActionHandler(action, null);
      } catch {
        /* ignore */
      }
    }
  };
}

/** Updates title/author/cover shown by the OS (e.g. after the user edits the book). */
export function setMediaMetadata(info: MediaMetadataInfo): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: info.title,
    artist: info.artist ?? '',
    album: 'BookByBook',
    artwork: [info.artwork],
  });
}
