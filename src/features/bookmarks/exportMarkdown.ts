import { bookmarksToMarkdown, type BookmarkView } from '../../domain/bookmarks';
import type { Translate } from '../../i18n/translate';

/**
 * Exports bookmarks to a Markdown file, entirely on the device. Uses the share
 * sheet where files can be shared (iOS/Android: save to Files, send to notes
 * apps); otherwise downloads the file.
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

  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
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
