import { clamp } from './progress';

/**
 * A multi-file audiobook is one audio edition whose files are its chapters, in
 * order. Positions are stored per file (fileId + seconds into that file); the
 * book-level position is derived from the durations of the previous files.
 */

/** "Cap 2.mp3" < "Cap 10.mp3", accent/case-insensitive. */
export function naturalCompare(a: string, b: string, locale = 'pt-BR'): number {
  return new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }).compare(a, b);
}

/**
 * Suggests a book title from chapter file names: the longest common prefix,
 * cleaned of trailing separators, chapter words and numbers.
 * ["Dom Casmurro - 01.mp3", "Dom Casmurro - 02.mp3"] -> "Dom Casmurro".
 */
export function commonTitle(fileNames: readonly string[]): string | null {
  const bases = fileNames.map((n) =>
    n
      .replace(/\.[^.]+$/, '')
      .replace(/_+/g, ' ')
      .trim(),
  );
  if (bases.length === 0) return null;
  let prefix = bases[0] ?? '';
  for (const b of bases.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < b.length && prefix[i]?.toLowerCase() === b[i]?.toLowerCase()) i++;
    prefix = prefix.slice(0, i);
  }
  const cleaned = prefix
    .replace(/\d+$/, '')
    .replace(/\b(cap[ií]tulo|chapter|cap|ch|parte|part|faixa|track|disc|disco)\s*$/i, '')
    .replace(/[\s\-–—_.,:;(#[]+$/, '')
    .trim();
  return cleaned.length >= 2 ? cleaned : null;
}

export interface ChapterTiming {
  durationSec: number | null;
}

/** Total duration, or null when any chapter duration is still unknown. */
export function totalDuration(chapters: readonly ChapterTiming[]): number | null {
  let total = 0;
  for (const c of chapters) {
    if (c.durationSec === null) return null;
    total += c.durationSec;
  }
  return total;
}

/** Seconds from the start of the book to `positionSec` inside chapter `index`. */
export function bookPosition(
  chapters: readonly ChapterTiming[],
  index: number,
  positionSec: number,
): number | null {
  let before = 0;
  for (let i = 0; i < index; i++) {
    const d = chapters[i]?.durationSec;
    if (d === null || d === undefined) return null;
    before += d;
  }
  return before + Math.max(0, positionSec);
}

/** Fraction (0..1) of the whole book listened up to that point. */
export function bookProgress(chapters: readonly ChapterTiming[], index: number, positionSec: number): number {
  const total = totalDuration(chapters);
  const pos = bookPosition(chapters, index, positionSec);
  if (total === null || pos === null || total <= 0) {
    // Durations unknown: fall back to chapter-based progress.
    return chapters.length ? clamp(index / chapters.length, 0, 1) : 0;
  }
  return clamp(pos / total, 0, 1);
}

/** The book is finished only at the end of its last chapter. */
export function isLastChapter(chapters: readonly unknown[], index: number): boolean {
  return index >= chapters.length - 1;
}
