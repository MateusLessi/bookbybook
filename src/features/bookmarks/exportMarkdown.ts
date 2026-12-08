import { bookmarksToMarkdown, type BookmarkView } from '../../domain/bookmarks';
import type { Translate } from '../../i18n/translate';

/**
 * Exports bookmarks to a Markdown file, entirely on the device: share sheet on
 * touch devices that can share files, download otherwise.
 */
export async function exportBookmarks(
  views: readonly BookmarkView[],
  t: Translate,
  language: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const now = new Date();
  const markdown = bookmarksToMarkdown(views, {
    heading: t('bookmarks.exportHeading'),
    exportedAt: t('bookmarks.exportedAt', { date: now.toLocaleString(language) }),
    chapter: (n) => t('bookmarks.chapter', { chapter: n }),
    by: (author) => t('bookmarks.by', { author }),
  });
  const name = `bookbybook-${t('bookmarks.fileName')}-${now.toISOString().slice(0, 10)}.md`;
  const file = new File([markdown], name, { type: 'text/markdown' });

  // Share sheet on touch devices (iOS/Android: save to Files, send to a notes app).
  // Desktops download, which is what people expect there (Chrome on Windows/Linux
  // would otherwise open the system share dialog).
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Share failed for another reason: fall back to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
  return 'downloaded';
}
