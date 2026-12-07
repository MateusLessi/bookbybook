import { BookOpen, Search, Trash2, Upload } from 'lucide-react';
import { useId, useRef, type ChangeEvent } from 'react';
import { filterLibrary, sortLibrary, type LibrarySort } from '../../application/library';
import { formatClock, progressFraction } from '../../domain/progress';
import type { LibraryItem } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { Cover } from '../../ui/Cover';
import { EmptyState } from '../../ui/EmptyState';
import { ProgressBar } from '../../ui/ProgressBar';
import { Skeleton } from '../../ui/Skeleton';
import { usePlayer } from '../player/playerStore';
import { useSettings } from '../settings/settingsStore';
import { useLibrary } from './libraryStore';

const SORTS: LibrarySort[] = ['recent', 'title', 'author', 'progress'];
const ACCEPTED_AUDIO = '.mp3,.m4a,.m4b,audio/mpeg,audio/mp4,audio/x-m4a,audio/x-m4b';

export function LibraryScreen() {
  const t = useSettings((s) => s.t);
  const language = useSettings((s) => s.settings.language);
  const { items, loaded, importing, query, sort, setQuery, setSort, importFiles } = useLibrary();
  const inputRef = useRef<HTMLInputElement>(null);
  const searchId = useId();

  const visible = sortLibrary(filterLibrary(items, query), sort, language);

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length) void importFiles(files);
  };

  const importButton = (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-accent px-4 text-sm font-medium text-on-accent transition focus-within:outline-2 focus-within:outline-offset-2 hover:opacity-90">
      <Upload size={18} aria-hidden="true" />
      {importing ? t('library.importing') : t('library.import')}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_AUDIO}
        multiple
        disabled={importing}
        onChange={onInput}
        className="sr-only"
        data-testid="import-input"
      />
    </label>
  );

  return (
    <section aria-labelledby="library-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="library-title" className="font-display text-3xl">
          {t('library.title')}
        </h1>
        {importButton}
      </div>

      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={searchId} className="relative min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <span className="sr-only">{t('library.search')}</span>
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
              placeholder={t('library.search')}
              className="min-h-11 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-sm placeholder:text-muted"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-muted">
            {t('library.sort')}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as LibrarySort)}
              className="min-h-11 rounded-full border border-line bg-surface px-3 text-ink"
            >
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`library.sort.${s}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {!loaded ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="aspect-[3/4]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={<BookOpen size={40} aria-hidden="true" />} title={t('library.empty.title')}>
          {t('library.empty.body')}
        </EmptyState>
      ) : visible.length === 0 ? (
        <p className="text-muted">{t('library.noResults', { query })}</p>
      ) : (
        <ul
          data-testid="library"
          className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
        >
          {visible.map((item) => (
            <LibraryCard key={item.work.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LibraryCard({ item }: { item: LibraryItem }) {
  const t = useSettings((s) => s.t);
  const open = usePlayer((s) => s.open);
  const remove = useLibrary((s) => s.remove);
  const isCurrent = usePlayer((s) => s.current?.work.id === item.work.id);
  const { work, progress } = item;
  const fraction = progressFraction(progress?.positionSec ?? 0, progress?.durationSec ?? null);
  const started = progress !== null && !progress.completed && progress.positionSec > 0;

  const status = progress?.completed
    ? t('library.completed')
    : progress
      ? t('library.progress', {
          percent: Math.round(fraction * 100),
          time: formatClock(progress.positionSec),
        })
      : t('library.notStarted');

  const onDelete = async () => {
    if (!window.confirm(t('library.deleteConfirm', { title: work.title }))) return;
    if (isCurrent) await usePlayer.getState().close();
    await remove(work.id);
  };

  return (
    <li className="group flex min-w-0 flex-col gap-2">
      <button
        type="button"
        onClick={() => void open(item)}
        className="relative block rounded-xl text-left"
        aria-label={`${started ? t('library.resume') : t('library.play')} ${work.title}`}
      >
        <Cover title={work.title} className="w-full transition group-hover:brightness-110" />
      </button>
      <div className="min-w-0">
        <p className="truncate font-medium" title={work.title}>
          {work.title}
        </p>
        <p className="truncate text-sm text-muted">{work.author ?? t('library.unknownAuthor')}</p>
      </div>
      <ProgressBar value={fraction} />
      <div className="flex items-center justify-between gap-1">
        <p className="truncate text-xs text-muted" data-testid="book-progress">
          {status}
        </p>
        <IconButton
          label={t('library.deleteLabel', { title: work.title })}
          onClick={() => void onDelete()}
          className="size-9 text-muted"
        >
          <Trash2 size={16} aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  );
}
