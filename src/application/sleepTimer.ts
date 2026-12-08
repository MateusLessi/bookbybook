import type { AudioEngine } from '../domain/ports';

/** Choices offered to the user, in minutes. */
export const SLEEP_TIMER_MINUTES = [5, 10, 15, 30, 45, 60] as const;
/** Volume fades out over the last seconds (where the platform allows volume changes). */
export const SLEEP_FADE_MS = 10_000;
const TICK_MS = 1_000;

export type SleepTimerState =
  { mode: 'off' } | { mode: 'duration'; remainingMs: number } | { mode: 'end-of-chapter' };

export interface SleepTimerDeps {
  engine: AudioEngine;
  now: () => number;
  /** Repeating timer; returns a cancel function. */
  every: (ms: number, fn: () => void) => () => void;
  /** Tells the player to stop when the current chapter ends (or stop doing so). */
  stopAtChapterEnd: (enabled: boolean) => void;
}

/**
 * Sleep timer that counts *listening* time: it does not run while paused.
 * Time is measured with the wall clock between events, so it stays correct
 * even when the browser throttles timers in the background (locked screen);
 * the pause then happens at the next tick or audio event.
 */
export class SleepTimer {
  private state: SleepTimerState = { mode: 'off' };
  private lastTick: number | null = null;
  private offs: (() => void)[] = [];

  constructor(
    private readonly deps: SleepTimerDeps,
    private readonly onChange: (state: SleepTimerState) => void,
  ) {}

  get current(): SleepTimerState {
    return this.state;
  }

  startMinutes(minutes: number): void {
    this.stop();
    this.state = { mode: 'duration', remainingMs: Math.max(1, minutes) * 60_000 };
    this.lastTick = this.deps.engine.snapshot().playing ? this.deps.now() : null;
    const { engine } = this.deps;
    this.offs = [
      this.deps.every(TICK_MS, () => this.tick()),
      engine.on('timeupdate', () => this.tick()),
      engine.on('play', () => {
        this.tick();
        this.lastTick = this.deps.now();
      }),
      engine.on('pause', () => {
        this.tick();
        this.lastTick = null;
      }),
    ];
    this.onChange(this.state);
  }

  startEndOfChapter(): void {
    this.stop();
    this.state = { mode: 'end-of-chapter' };
    this.deps.stopAtChapterEnd(true);
    this.onChange(this.state);
  }

  /** Called by the player when it stopped at a chapter end because of this timer. */
  chapterEndReached(): void {
    if (this.state.mode === 'end-of-chapter') this.stop();
  }

  stop(): void {
    const wasOn = this.state.mode !== 'off';
    this.offs.forEach((off) => {
      off();
    });
    this.offs = [];
    if (this.state.mode === 'end-of-chapter') this.deps.stopAtChapterEnd(false);
    this.deps.engine.setVolume(1);
    this.state = { mode: 'off' };
    this.lastTick = null;
    if (wasOn) this.onChange(this.state);
  }

  private tick(): void {
    if (this.state.mode !== 'duration') return;
    const playing = this.deps.engine.snapshot().playing;
    const now = this.deps.now();
    if (this.lastTick !== null) {
      this.state = { mode: 'duration', remainingMs: this.state.remainingMs - (now - this.lastTick) };
    }
    this.lastTick = playing ? now : null;
    const remaining = this.state.remainingMs;
    if (remaining <= 0) {
      // Detach listeners first (pausing emits 'pause'), pause, then restore the volume.
      this.offs.forEach((off) => {
        off();
      });
      this.offs = [];
      this.deps.engine.pause();
      this.stop();
      return;
    }
    this.deps.engine.setVolume(remaining < SLEEP_FADE_MS ? remaining / SLEEP_FADE_MS : 1);
    this.onChange(this.state);
  }
}
