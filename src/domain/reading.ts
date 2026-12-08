import type { TextLocation } from './types';

/** An entry of the text's table of contents, pointing at a section (spine item, page, TXT chapter). */
export interface TextChapter {
  title: string;
  section: number;
  /** Element id inside the section (EPUB), when the chapter starts mid-section. */
  fragment?: string;
}

/** Index of the chapter that contains `section` (last chapter starting at or before it), or 0. */
export function chapterAtSection(chapters: readonly TextChapter[], section: number): number {
  let found = 0;
  chapters.forEach((c, i) => {
    if (c.section <= section) found = i;
  });
  return found;
}

/** Overall progress, assuming sections of similar length (good enough for a progress bar). */
export function locationFraction(location: TextLocation, sectionCount: number): number {
  if (sectionCount <= 0) return 0;
  const f = (location.section + Math.min(1, Math.max(0, location.offset))) / sectionCount;
  return Math.min(1, Math.max(0, f));
}

export function locationAtFraction(fraction: number, sectionCount: number): TextLocation {
  const total = Math.min(1, Math.max(0, fraction)) * Math.max(1, sectionCount);
  const section = Math.min(Math.max(0, sectionCount - 1), Math.floor(total));
  return { section, offset: Math.min(1, total - section) };
}

// ── Plain text ───────────────────────────────────────────────────────────────

export interface TxtSection {
  title: string;
  paragraphs: string[];
}

const HEADING =
  /^(?:cap[ií]tulo|chapter|parte|part|livro|book|pr[oó]logo|prologue|ep[ií]logo|epilogue)\b.{0,80}$/i;

/**
 * Splits plain text into chapters at lines that look like headings
 * ("Capítulo 3", "CHAPTER IV", "Prólogo"). Without headings, splits every
 * ~400 paragraphs so a huge file never renders as one block.
 */
export function splitTxt(text: string, fallbackTitle: (n: number) => string): TxtSection[] {
  const paragraphs = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
  const sections: TxtSection[] = [];
  let current: TxtSection | null = null;
  for (const p of paragraphs) {
    if (HEADING.test(p)) {
      current = { title: p, paragraphs: [] };
      sections.push(current);
      continue;
    }
    if (!current || current.paragraphs.length >= 400) {
      current = { title: fallbackTitle(sections.length + 1), paragraphs: [] };
      sections.push(current);
    }
    current.paragraphs.push(p);
  }
  return sections.length > 0 ? sections : [{ title: fallbackTitle(1), paragraphs: [] }];
}

/** Decodes a TXT file: UTF-8 when valid (with or without BOM), else Windows-1252 (old Brazilian files). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// ── Audio ↔ text chapter mapping ─────────────────────────────────────────────

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

function roman(s: string): number | null {
  if (!/^[ivxlc]+$/i.test(s)) return null;
  let total = 0;
  const chars = s.toLowerCase();
  for (let i = 0; i < chars.length; i++) {
    const v = ROMAN[chars[i] ?? ''] ?? 0;
    const next = ROMAN[chars[i + 1] ?? ''] ?? 0;
    total += v < next ? -v : v;
  }
  return total;
}

/** "Capítulo 12", "12 - Título", "Chapter XII" → 12. */
export function chapterNumber(title: string): number | null {
  const m =
    /(?:cap[ií]tulo|chapter|cap\.?|ch\.?)\s*([0-9]+|[ivxlc]+)\b/i.exec(title) ?? /^\s*([0-9]+)\b/.exec(title);
  if (!m?.[1]) return null;
  return /^\d+$/.test(m[1]) ? Number(m[1]) : roman(m[1]);
}

/**
 * Automatic audio → text chapter mapping:
 * 1. same number of chapters → by order;
 * 2. otherwise by chapter number found in both titles ("Capítulo 3" ↔ "3. …");
 * 3. otherwise proportionally to the chapter position.
 */
export function autoMapChapters(audioTitles: readonly string[], textTitles: readonly string[]): number[] {
  const a = audioTitles.length;
  const t = textTitles.length;
  if (a === 0 || t === 0) return [];
  if (a === t) return audioTitles.map((_, i) => i);
  const textByNumber = new Map<number, number>();
  textTitles.forEach((title, i) => {
    const n = chapterNumber(title);
    if (n !== null && !textByNumber.has(n)) textByNumber.set(n, i);
  });
  return audioTitles.map((title, i) => {
    const n = chapterNumber(title);
    const byNumber = n !== null ? textByNumber.get(n) : undefined;
    if (byNumber !== undefined) return byNumber;
    return a === 1 ? 0 : Math.round((i * (t - 1)) / (a - 1));
  });
}

/** Mapping with the user's corrections applied. */
export function applyOverrides(
  auto: readonly number[],
  overrides: Readonly<Record<number, number>>,
): number[] {
  return auto.map((v, i) => overrides[i] ?? v);
}

/** Text chapter → audio chapter: the first audio chapter mapped to it, else the last one mapped before it. */
export function audioChapterForText(mapping: readonly number[], textChapter: number): number {
  const exact = mapping.indexOf(textChapter);
  if (exact >= 0) return exact;
  let best = 0;
  mapping.forEach((t, i) => {
    if (t <= textChapter) best = i;
  });
  return best;
}
