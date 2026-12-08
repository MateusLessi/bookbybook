import { Bookmark as BookmarkIcon, Download, Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { searchBookmarks } from '../../domain/bookmarks';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { useSettings } from '../settings/settingsStore';
import { BookmarkList } from './BookmarkList';
import { useBookmarks } from './bookmarksStore';
import { exportBookmarks } from './exportMarkdown';

/** All bookmarks and notes across books: search, jump, edit and export to Markdown. */
export function BookmarksScreen() {
  const t = useSettings((s) => s.t);
  const language = useSettings((s) => s.settings.language);
  const { views, loaded, refresh } = useBookmarks();
  const [query, setQuery] = useState('');
  const searchId = useId();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const visible = searchBookmarks(views, query);

  return (
    <section aria-labelledby="bookmarks-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="bookmarks-title" className="font-display text-3xl">
          {t('bookmarks.title')}
        </h1>
        {views.length > 0 && (
          <Button onClick={() => void exportBookmarks(visible, t, language)}>
            <Download size={18} aria-hidden="true" />
            {query.trim() ? t('bookmarks.exportFiltered') : t('bookmarks.export')}
          </Button>
        )}
      </div>

      {loaded && views.length === 0 ? (
        <EmptyState icon={<BookmarkIcon size={40} />} title={t('bookmarks.emptyTitle')}>
          {t('bookmarks.emptyHint')}
        </EmptyState>
      ) : (
        <>
          <label htmlFor={searchId} className="relative">
            <span className="sr-only">{t('bookmarks.search')}</span>
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('bookmarks.search')}
              className="min-h-11 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-sm placeholder:text-muted"
            />
          </label>
          {visible.length === 0 ? (
            <p className="text-sm text-muted">{t('bookmarks.noResults')}</p>
          ) : (
            <BookmarkList views={visible} showBook />
          )}
        </>
      )}
    </section>
  );
}
