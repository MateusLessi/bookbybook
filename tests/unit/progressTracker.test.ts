import { describe, expect, it } from 'vitest';
import { ProgressTracker, SAVE_INTERVAL_MS } from '../../src/application/progressTracker';
import { FakeClock, InMemoryPlaybackRepository } from '../support/fakes';

function setup() {
  const clock = new FakeClock();
  const repo = new InMemoryPlaybackRepository();
  const tracker = new ProgressTracker(repo, clock, 'book-1', 'file-1');
  return { clock, repo, tracker };
}

describe('ProgressTracker', () => {
  it('saves on the first tick and then at most once per interval', async () => {
    const { clock, repo, tracker } = setup();
    await tracker.tick(1, 100, 1);
    clock.advance(1000);
    await tracker.tick(2, 100, 1);
    clock.advance(SAVE_INTERVAL_MS);
    await tracker.tick(7, 100, 1);
    expect(repo.saves.map((s) => s.positionSec)).toEqual([1, 7]);
  });

  it('bounds the loss on a crash to one interval', async () => {
    const { clock, repo, tracker } = setup();
    // Simulate 60 s of playback with timeupdate every 250 ms and no pause event.
    for (let t = 0; t <= 60_000; t += 250) {
      clock.time = 1_000_000 + t;
      await tracker.tick(t / 1000, 100, 1);
    }
    const last = repo.saves.at(-1)!;
    expect(60 - last.positionSec).toBeLessThanOrEqual(SAVE_INTERVAL_MS / 1000);
  });

  it('flush saves immediately (pause, seek, page hidden)', async () => {
    const { repo, tracker } = setup();
    await tracker.tick(10, 100, 1);
    await tracker.flush(4, 100, 1); // user rewound on purpose
    expect(repo.saves.at(-1)?.positionSec).toBe(4);
  });

  it('keeps writes in order', async () => {
    const { clock, repo, tracker } = setup();
    const a = tracker.flush(10, 100, 1);
    clock.advance(1);
    const b = tracker.flush(20, 100, 1);
    await Promise.all([a, b]);
    expect(repo.saves.map((s) => s.positionSec)).toEqual([10, 20]);
  });

  it('records rate (clamped) and completion', async () => {
    const { repo, tracker } = setup();
    await tracker.flush(99.5, 100, 9);
    expect(repo.saves.at(-1)).toMatchObject({ playbackRate: 3, completed: true, fileId: 'file-1' });
  });

  it('does not reject when the repository fails', async () => {
    const clock = new FakeClock();
    const tracker = new ProgressTracker(
      { get: async () => undefined, save: async () => Promise.reject(new Error('disk')) },
      clock,
      'b',
      'f',
    );
    const original = console.error;
    console.error = () => undefined;
    await expect(tracker.flush(1, 10, 1)).resolves.toBeUndefined();
    console.error = original;
  });
});
