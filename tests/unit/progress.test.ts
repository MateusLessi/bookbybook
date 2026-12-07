import { describe, expect, it } from 'vitest';
import {
  clampPlaybackRate,
  formatClock,
  isCompleted,
  progressFraction,
  resumePosition,
  RESUME_REWIND_SEC,
} from '../../src/domain/progress';

describe('progressFraction', () => {
  it('returns 0 when duration is unknown or invalid', () => {
    expect(progressFraction(10, null)).toBe(0);
    expect(progressFraction(10, 0)).toBe(0);
    expect(progressFraction(10, Number.NaN)).toBe(0);
  });
  it('is clamped to [0, 1]', () => {
    expect(progressFraction(50, 100)).toBe(0.5);
    expect(progressFraction(150, 100)).toBe(1);
    expect(progressFraction(-5, 100)).toBe(0);
  });
});

describe('resumePosition', () => {
  it('rewinds a little so the listener regains context', () => {
    expect(resumePosition({ positionSec: 100, durationSec: 600, completed: false })).toBe(
      100 - RESUME_REWIND_SEC,
    );
  });
  it('never goes below zero', () => {
    expect(resumePosition({ positionSec: 1, durationSec: 600, completed: false })).toBe(0);
  });
  it('restarts completed books', () => {
    expect(resumePosition({ positionSec: 599, durationSec: 600, completed: true })).toBe(0);
  });
  it('respects a position the user moved backwards (no max-position logic)', () => {
    expect(resumePosition({ positionSec: 30, durationSec: 600, completed: false })).toBe(28);
  });
});

describe('isCompleted', () => {
  it('detects the end of the book', () => {
    expect(isCompleted(599, 600)).toBe(true);
    expect(isCompleted(500, 600)).toBe(false);
    expect(isCompleted(500, null)).toBe(false);
  });
});

describe('clampPlaybackRate', () => {
  it('keeps the rate within 0.5x..3x', () => {
    expect(clampPlaybackRate(0.1)).toBe(0.5);
    expect(clampPlaybackRate(5)).toBe(3);
    expect(clampPlaybackRate(1.5)).toBe(1.5);
    expect(clampPlaybackRate(Number.NaN)).toBe(0.5);
  });
});

describe('formatClock', () => {
  it('formats minutes and hours', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(-3)).toBe('0:00');
  });
});
