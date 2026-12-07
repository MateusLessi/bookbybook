import type { PlaybackState } from './types';

export const MIN_PLAYBACK_RATE = 0.5;
export const MAX_PLAYBACK_RATE = 3;
/** Speeds offered in the UI. */
export const PLAYBACK_RATES: readonly number[] = [0.5, 0.75, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/** Seconds rewound when resuming, so the listener regains context. */
export const RESUME_REWIND_SEC = 2;
/** A book counts as completed when the remaining time is below this threshold. */
export const COMPLETION_THRESHOLD_SEC = 1.5;

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(Math.max(value, min), max);
}

export function clampPlaybackRate(rate: number): number {
  return clamp(rate, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE);
}

/** Fraction (0..1) of the book already played. Returns 0 when duration is unknown. */
export function progressFraction(positionSec: number, durationSec: number | null): number {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) return 0;
  return clamp(positionSec / durationSec, 0, 1);
}

export function isCompleted(positionSec: number, durationSec: number | null): boolean {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) return false;
  return durationSec - positionSec <= COMPLETION_THRESHOLD_SEC;
}

/**
 * Where playback should start when the user resumes a book.
 * - Completed books restart from the beginning.
 * - Otherwise rewind a little (never below 0, never past the end).
 */
export function resumePosition(
  state: Pick<PlaybackState, 'positionSec' | 'durationSec' | 'completed'>,
): number {
  if (state.completed) return 0;
  const target = state.positionSec - RESUME_REWIND_SEC;
  const max =
    state.durationSec !== null && state.durationSec > 0 ? state.durationSec : Number.POSITIVE_INFINITY;
  return clamp(target, 0, max);
}

export function formatClock(totalSec: number): string {
  const safe = Number.isFinite(totalSec) && totalSec > 0 ? Math.floor(totalSec) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
