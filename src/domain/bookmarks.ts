import { formatClock } from './progress';
import type { Bookmark } from './types';

/** Limits for user text in bookmarks. */
export const BOOKMARK_LIMITS = { title: 200, note: 10_000 } as const;

/** A bookmark with the book/chapter context needed to show, search and export it. */
export interface BookmarkView {
  bookmark: Bookmark;
  workTitle: string;
  workAuthor: string | null;
  /** 0-based; -1 when the file no longer exists. */
  chapterIndex: number;
  chapterCount: number;
}

/** Book order, then chapter, then position: reading order. */
export function compareBookmarkViews(a: BookmarkView, b: BookmarkView): number {
  return (
    a.workTitle.localeCompare(b.workTitle, 'pt-BR', { sensitivity: 'base' }) ||
    a.bookmark.workId.localeCompare(b.bookmark.workId) ||
    a.chapterIndex - b.chapterIndex ||
    a.bookmark.positionSec - b.bookmark.positionSec
  );
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');

/** Case- and accent-insensitive search in bookmark title, note and book title/author. Every word must match. */
export function searchBookmarks(views: readonly BookmarkView[], query: string): BookmarkView[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...views];
  return views.filter((v) => {
    const haystack = fold([v.bookmark.title, v.bookmark.note, v.workTitle, v.workAuthor ?? ''].join('\n'));
    return words.every((w) => haystack.includes(w));
  });
}

/** Where a bookmark is, e.g. "Cap. 2 · 12:34" or "12:34" for single-file books. */
export function bookmarkLocation(view: BookmarkView, chapterLabel: (n: number) => string): string {
  const time = formatClock(view.bookmark.positionSec);
  return view.chapterCount > 1 && view.chapterIndex >= 0
    ? `${chapterLabel(view.chapterIndex + 1)} · ${time}`
    : time;
}

/** Escapes characters that would change Markdown structure in user text. */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]{}<>#|!~])/g, '\\$1');
}

export interface MarkdownLabels {
  heading: string;
  exportedAt: string;
  chapter: (n: number) => string;
  by: (author: string) => string;
}

/**
 * Exports bookmarks as Markdown, grouped by book in reading order. Notes keep
 * their line breaks as a block quote; all user text is escaped.
 */
export function bookmarksToMarkdown(views: readonly BookmarkView[], labels: MarkdownLabels): string {
  const sorted = [...views].sort(compareBookmarkViews);
  const lines = [`# ${labels.heading}`, '', `_${labels.exportedAt}_`];
  let workId: string | null = null;
  for (const view of sorted) {
    if (view.bookmark.workId !== workId) {
      workId = view.bookmark.workId;
      lines.push('', `## ${escapeMarkdown(view.workTitle)}`);
      if (view.workAuthor) lines.push('', `_${labels.by(escapeMarkdown(view.workAuthor))}_`);
      lines.push('');
    }
    const where = bookmarkLocation(view, labels.chapter);
    const title = view.bookmark.title.trim();
    lines.push(`- **${where}**${title ? ` ${escapeMarkdown(title)}` : ''}`);
    const note = view.bookmark.note.trim();
    if (note) {
      for (const line of note.split(/\r?\n/)) lines.push(`  > ${escapeMarkdown(line)}`.trimEnd());
    }
  }
  return `${lines.join('\n')}\n`;
}
