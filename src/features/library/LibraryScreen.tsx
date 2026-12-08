import { BookOpen, FilePlus, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { readerHref } from '../../app/router';
import { filterLibrary, sortLibrary, type LibrarySort } from '../../application/library';
import { formatClock } from '../../domain/progress';
import type { LibraryItem } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { WorkCover } from '../covers/WorkCover';
import { EmptyState } from '../../ui/EmptyState';
import { ProgressBar } from '../../ui/ProgressBar';
import { Skeleton } from '../../ui/Skeleton';
import { usePlayer } from '../player/playerStore';
import { useSettings } from '../settings/settingsStore';
import { DeleteDialog } from './DeleteDialog';
import { EditDialog } from './EditDialog';
import { InstallHint } from './InstallHint';
import { useLibrary } from './libraryStore';

const SORTS: LibrarySort[] = ['recent', 'title', 'author', 'progress'];
const ACCEPTED_AUDIO = '.mp3,.m4a,.m4b,audio/mpeg,audio/mp4,audio/x-m4a,audio/x-m4b';
const ACCEPTED_TEXT = '.epub,.pdf,.txt,application/epub+zip,application/pdf,text/plain';

export function LibraryScreen() {
  const t = useSettings((s) => s.t);
  const language = useSettings((s) => s.settings.language);
  const { items, loaded, importing, query, sort, setQuery, setSort, requestImport } = useLibrary();
  const [toDelete, setToDelete] = useState<LibraryItem | null>(null);
  const [toEdit, setToEdit] = useState<LibraryItem | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchId = useId();

  const visible = sortLibrary(filterLibrary(items, query), sort, language);

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    requestImport(files);
  };

  const importButton = (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-accent px-4 text-sm font-medium text-on-accent transition focus-within:outline-2 focus-within:outline-offset-2 hover:opacity-90">
      <Upload size={18} aria-hidden="true" />
      {importing ? t('library.importing') : t('library.import')}
      <input
        ref={inputRef}
        type="file"
        accept={`${ACCEPTED_AUDIO},${ACCEPTED_TEXT}`}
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

      <InstallHint />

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
            <LibraryCard key={item.work.id} item={item} onEdit={setToEdit} onDelete={setToDelete} />
          ))}
        </ul>
      )}
      <EditDialog
        item={toEdit}
        onClose={() => {
          setToEdit(null);
        }}
      />
      <DeleteDialog
        item={toDelete}
        onClose={() => {
          setToDelete(null);
        }}
      />
    </section>
  );
}

function LibraryCard({
  item,
  onEdit,
  onDelete,
}: {
  item: LibraryItem;
  onEdit: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
}) {
  const t = useSettings((s) => s.t);
  const open = usePlayer((s) => s.open);
  const attachText = useLibrary((s) => s.attachText);
  const { work, progress, fraction, chapterCount, currentChapter, audioEdition, textEdition, reading } = item;
  const readPercent = Math.round((reading?.fraction ?? 0) * 100);
  const started =
    progress !== null && !progress.completed && (progress.positionSec > 0 || currentChapter > 0);

  const where =
    chapterCount > 1
      ? t('library.chapterOf', { chapter: currentChapter + 1, total: chapterCount })
      : formatClock(progress?.positionSec ?? 0);
  const status = !audioEdition
    ? reading
      ? t('library.readPercent', { percent: readPercent })
      : t('library.notStartedReading')
    : progress?.completed
      ? t('library.completed')
      : started
        ? t('library.progress', { percent: Math.round(fraction * 100), where })
        : chapterCount > 1
          ? t('library.chapters', { count: chapterCount })
          : t('library.notStarted');

  return (
    <li className="group flex min-w-0 flex-col gap-2">
      {audioEdition ? (
        <button
          type="button"
          onClick={() => void open(item)}
          className="relative block rounded-xl text-left"
          aria-label={`${started ? t('library.resume') : t('library.play')} ${work.title}`}
        >
          <WorkCover work={work} className="w-full transition group-hover:brightness-110" />
        </button>
      ) : (
        <a
          href={readerHref(work.id)}
          className="relative block rounded-xl"
          aria-label={`${t('library.read')} ${work.title}`}
        >
          <WorkCover work={work} className="w-full transition group-hover:brightness-110" />
        </a>
      )}
      <div className="min-w-0">
        <p className="truncate font-medium" title={work.title}>
          {work.title}
        </p>
        <p className="truncate text-sm text-muted">{work.author ?? t('library.unknownAuthor')}</p>
      </div>
      {audioEdition && textEdition && (
        <a
          href={readerHref(work.id)}
          className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-full border border-line px-3 text-xs font-medium hover:bg-surface-2"
          aria-label={`${t('library.read')} ${work.title}`}
        >
          <BookOpen size={14} aria-hidden="true" />
          {t('library.read')}
          {reading ? ` · ${String(readPercent)}%` : ''}
        </a>
      )}
      {audioEdition && !textEdition && (
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 self-start rounded-full border border-dashed border-line px-3 text-xs text-muted focus-within:ring-2 focus-within:ring-accent hover:bg-surface-2">
          <FilePlus size={14} aria-hidden="true" />
          {t('library.addText')}
          <input
            type="file"
            accept={ACCEPTED_TEXT}
            className="sr-only"
            aria-label={t('library.addTextLabel', { title: work.title })}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void attachText(work.id, file);
            }}
          />
        </label>
      )}
      <ProgressBar value={audioEdition ? fraction : (reading?.fraction ?? 0)} />
      <div className="flex items-center justify-between gap-1">
        <p className="truncate text-xs text-muted" data-testid="book-progress">
          {status}
        </p>
        <span className="flex shrink-0">
          <IconButton
            label={t('library.editLabel', { title: work.title })}
            onClick={() => {
              onEdit(item);
            }}
            className="size-9 text-muted"
          >
            <Pencil size={16} aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t('library.deleteLabel', { title: work.title })}
            onClick={() => {
              onDelete(item);
            }}
            className="size-9 text-muted"
          >
            <Trash2 size={16} aria-hidden="true" />
          </IconButton>
        </span>
      </div>
    </li>
  );
}
