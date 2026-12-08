import { locationFraction } from '../domain/reading';
import type { Clock, TextRepository } from '../domain/ports';
import type { EditionId, TextLocation } from '../domain/types';

/**
 * Saves the reading position at most every few seconds while scrolling, and
 * immediately on flush() (leaving the reader, page hidden).
 */
export class ReadingTracker {
  private pending: TextLocation | null = null;
  private lastSave = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly texts: TextRepository,
    private readonly clock: Clock,
    private readonly editionId: EditionId,
    private readonly sectionCount: number,
    private readonly intervalMs = 2_000,
  ) {}

  update(location: TextLocation): void {
    this.pending = location;
    if (this.clock.now() - this.lastSave >= this.intervalMs) void this.flush();
    // Trailing save: the last position is written even if the reader stops scrolling.
    else this.timer ??= setTimeout(() => void this.flush(), this.intervalMs);
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const location = this.pending;
    if (!location) return;
    this.pending = null;
    this.lastSave = this.clock.now();
    await this.texts.saveReading({
      editionId: this.editionId,
      location,
      fraction: locationFraction(location, this.sectionCount),
      updatedAt: this.clock.now(),
    });
  }
}
