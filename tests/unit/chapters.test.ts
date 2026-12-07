import { describe, expect, it } from 'vitest';
import {
  bookPosition,
  bookProgress,
  commonTitle,
  naturalCompare,
  totalDuration,
} from '../../src/domain/chapters';

describe('naturalCompare', () => {
  it('orders numbers numerically and ignores case/accents', () => {
    const names = ['Cap 10.mp3', 'cap 2.mp3', 'Capítulo 1.mp3', 'Cap 1.mp3'];
    expect([...names].sort(naturalCompare)).toEqual([
      'Cap 1.mp3',
      'cap 2.mp3',
      'Cap 10.mp3',
      'Capítulo 1.mp3',
    ]);
  });
});

describe('commonTitle', () => {
  it.each([
    [['Dom Casmurro - 01.mp3', 'Dom Casmurro - 02.mp3'], 'Dom Casmurro'],
    [['O Cortiço Capítulo 1.mp3', 'O Cortiço Capítulo 12.mp3'], 'O Cortiço'],
    [['Book_Part_1.m4a', 'Book_Part_2.m4a'], 'Book'],
    [['a.mp3', 'b.mp3'], null],
  ])('%j → %s', (names, expected) => {
    expect(commonTitle(names)).toBe(expected);
  });
});

describe('book position across chapters', () => {
  const chapters = [{ durationSec: 100 }, { durationSec: 200 }, { durationSec: 100 }];
  it('adds the durations of previous chapters', () => {
    expect(totalDuration(chapters)).toBe(400);
    expect(bookPosition(chapters, 1, 50)).toBe(150);
    expect(bookProgress(chapters, 2, 50)).toBe(350 / 400);
  });
  it('falls back to chapter count when a duration is unknown', () => {
    const partial = [{ durationSec: 100 }, { durationSec: null }, { durationSec: 100 }, { durationSec: 100 }];
    expect(totalDuration(partial)).toBeNull();
    expect(bookProgress(partial, 2, 10)).toBe(0.5);
  });
});
