import { describe, expect, it } from 'vitest';
import { SleepTimer, type SleepTimerState } from '../../src/application/sleepTimer';
import { FakeClock, FakeEngine } from '../support/fakes';

function setup() {
  const engine = new FakeEngine();
  const clock = new FakeClock(0);
  const ticks = new Set<() => void>();
  const states: SleepTimerState[] = [];
  let stopAtEnd = false;
  const timer = new SleepTimer(
    {
      engine,
      now: () => clock.now(),
      every: (_ms, fn) => {
        ticks.add(fn);
        return () => ticks.delete(fn);
      },
      stopAtChapterEnd: (on) => {
        stopAtEnd = on;
      },
    },
    (s) => states.push(s),
  );
  /** Advances time and fires the interval, like the browser would. */
  const pass = (ms: number) => {
    clock.advance(ms);
    ticks.forEach((fn) => {
      fn();
    });
  };
  return { engine, timer, pass, states, ticks, stopAtEnd: () => stopAtEnd };
}

describe('SleepTimer', () => {
  it('pauses after the chosen listening time and restores the volume', async () => {
    const { engine, timer, pass, ticks } = setup();
    await engine.play();
    timer.startMinutes(5);
    pass(4 * 60_000);
    expect(timer.current).toEqual({ mode: 'duration', remainingMs: 60_000 });
    pass(55_000);
    expect(engine.volume).toBeCloseTo(0.5);
    pass(5_000);
    expect(engine.state.playing).toBe(false);
    expect(engine.volume).toBe(1);
    expect(timer.current).toEqual({ mode: 'off' });
    expect(ticks.size).toBe(0);
  });

  it('does not count time while paused', async () => {
    const { engine, timer, pass } = setup();
    await engine.play();
    timer.startMinutes(10);
    pass(60_000);
    engine.pause();
    pass(30 * 60_000);
    expect(timer.current).toEqual({ mode: 'duration', remainingMs: 9 * 60_000 });
    await engine.play();
    pass(60_000);
    expect(timer.current).toEqual({ mode: 'duration', remainingMs: 8 * 60_000 });
  });

  it('catches up after a long throttled gap (locked screen)', async () => {
    const { engine, timer, pass } = setup();
    await engine.play();
    timer.startMinutes(15);
    pass(20 * 60_000); // no ticks for 20 min, then one
    expect(engine.state.playing).toBe(false);
    expect(timer.current.mode).toBe('off');
  });

  it('end of chapter arms the player and clears itself when reached or stopped', () => {
    const { timer, stopAtEnd } = setup();
    timer.startEndOfChapter();
    expect(stopAtEnd()).toBe(true);
    timer.chapterEndReached();
    expect(timer.current.mode).toBe('off');
    timer.startEndOfChapter();
    timer.startMinutes(5);
    expect(stopAtEnd()).toBe(false);
    timer.stop();
    expect(timer.current.mode).toBe('off');
  });
});
