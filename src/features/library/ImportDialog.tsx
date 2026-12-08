import { useEffect, useRef, useState } from 'react';
import { commonTitle, naturalCompare } from '../../domain/chapters';
import { bookInfoFromTags } from '../../domain/tags';
import { readTags } from '../../infrastructure/metadata/readTags';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useSettings } from '../settings/settingsStore';
import { useLibrary, type ImportMode } from './libraryStore';

/** Asked when several files are imported at once: one book with chapters, or separate books? */
export function ImportDialog() {
  const pending = useLibrary((s) => s.pendingImport);
  // Remount per selection so the form starts from fresh defaults.
  return pending ? <ImportForm key={pending.map((f) => f.name).join('|')} files={pending} /> : null;
}

function ImportForm({ files }: { files: File[] }) {
  const t = useSettings((s) => s.t);
  const { confirmImport, cancelImport } = useLibrary();
  const ordered = [...files].sort((a, b) => naturalCompare(a.name, b.name));
  const [mode, setMode] = useState<ImportMode>('one-book');
  const [title, setTitle] = useState(() => commonTitle(ordered.map((f) => f.name)) ?? '');
  const edited = useRef(false);
  const first = ordered[0];

  // The album tag usually names the book better than the file names: suggest it unless the user typed.
  useEffect(() => {
    if (!first) return;
    let alive = true;
    void readTags(first).then((tags) => {
      const fromTags = bookInfoFromTags(tags, files.length).title;
      if (alive && fromTags && !edited.current) setTitle(fromTags);
    });
    return () => {
      alive = false;
    };
  }, [first, files.length]);

  return (
    <Dialog
      open
      onClose={cancelImport}
      title={t('import.title', { count: files.length })}
      actions={
        <>
          <Button onClick={cancelImport}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={() => void confirmImport(mode, title)}>
            {t('import.confirm')}
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('import.title', { count: files.length })}</legend>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3 has-checked:border-accent">
          <input
            type="radio"
            name="mode"
            checked={mode === 'one-book'}
            onChange={() => setMode('one-book')}
            className="mt-1"
          />
          <span>
            <span className="block font-medium">{t('import.oneBook')}</span>
            <span className="text-muted">{t('import.oneBookHint', { count: files.length })}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3 has-checked:border-accent">
          <input
            type="radio"
            name="mode"
            checked={mode === 'separate'}
            onChange={() => setMode('separate')}
            className="mt-1"
          />
          <span>
            <span className="block font-medium">{t('import.separate')}</span>
            <span className="text-muted">{t('import.separateHint', { count: files.length })}</span>
          </span>
        </label>
      </fieldset>

      {mode === 'one-book' && (
        <div className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-muted">{t('import.bookTitle')}</span>
            <input
              value={title}
              onChange={(e) => {
                edited.current = true;
                setTitle(e.target.value);
              }}
              maxLength={200}
              className="min-h-11 rounded-xl border border-line bg-bg px-3"
            />
          </label>
          <div>
            <p className="mb-1 text-muted">{t('import.order')}</p>
            <ol className="max-h-40 list-inside list-decimal overflow-auto rounded-xl border border-line px-3 py-2 text-xs marker:text-muted">
              {ordered.map((f) => (
                <li key={f.name} className="truncate py-0.5">
                  {f.name}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Dialog>
  );
}
