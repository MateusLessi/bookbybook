import { clampPlaybackRate, isCompleted } from '../domain/progress';
import type { Clock, PlaybackRepository } from '../domain/ports';
import type { AudioFileId, EditionId, PlaybackState } from '../domain/types';

export const SAVE_INTERVAL_MS = 5_000;

/**
 * Persists playback progress at short intervals *and* on relevant events.
 *
 * Final events (pagehide, visibilitychange) are unreliable on mobile — iOS may
 * kill a backgrounded PWA without firing them — so the periodic save is the
 * primary guarantee: in the worst case the user loses ~SAVE_INTERVAL_MS of
 * progress. Event-driven saves are a best-effort improvement on top of it.
 */
export class ProgressTracker {
  private lastSavedAt = Number.NEGATIVE_INFINITY;
  private lastSavedPosition = Number.NaN;
  private pending: Promise<void> = Promise.resolve();

  constructor(
    private readonly repo: PlaybackRepository,
    private readonly clock: Clock,
    private readonly editionId: EditionId,
    private readonly fileId: AudioFileId,
  ) {}

  /** Call on every `timeupdate`. Saves only when the interval elapsed. */
  tick(
    positionSec: number,
    durationSec: number | null,
    playbackRate: number,
    canComplete = true,
  ): Promise<void> {
    if (this.clock.now() - this.lastSavedAt < SAVE_INTERVAL_MS) return this.pending;
    return this.flush(positionSec, durationSec, playbackRate, canComplete);
  }

  /** Forces a save (pause, seek, rate change, chapter change, page hidden). */
  /** `canComplete` is false for chapters that are not the last one of the book. */
  flush(
    positionSec: number,
    durationSec: number | null,
    playbackRate: number,
    canComplete = true,
  ): Promise<void> {
    const now = this.clock.now();
    if (positionSec === this.lastSavedPosition && now - this.lastSavedAt < SAVE_INTERVAL_MS) {
      return this.pending;
    }
    this.lastSavedAt = now;
    this.lastSavedPosition = positionSec;
    const state: PlaybackState = {
      editionId: this.editionId,
      fileId: this.fileId,
      positionSec: Math.max(0, positionSec),
      durationSec,
      playbackRate: clampPlaybackRate(playbackRate),
      completed: canComplete && isCompleted(positionSec, durationSec),
      updatedAt: now,
    };
    // Serialise writes so an older position never overwrites a newer one.
    this.pending = this.pending
      .then(() => this.repo.save(state))
      .catch((error: unknown) => {
        console.error('[bookbybook] failed to persist progress', error);
      });
    return this.pending;
  }
}
