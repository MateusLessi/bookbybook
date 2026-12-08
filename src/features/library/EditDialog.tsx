import { ImageMinus, ImagePlus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { LIMITS } from '../../application/library';
import { DomainError } from '../../domain/errors';
import type { LibraryItem } from '../../domain/types';
import { prepareCover } from '../../infrastructure/images/prepareCover';
import { Button } from '../../ui/Button';
import { Cover } from '../../ui/Cover';
import { Dialog } from '../../ui/Dialog';
import { WorkCover } from '../covers/WorkCover';
import { useSettings } from '../settings/settingsStore';
import { useLibrary } from './libraryStore';

export function EditDialog({ item, onClose }: { item: LibraryItem | null; onClose: () => void }) {
  // Remount per book so the form starts from its current values.
  return item ? <EditForm key={item.work.id} item={item} onClose={onClose} /> : null;
}

const field = 'min-h-11 rounded-xl border border-line bg-bg px-3';

function EditForm({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  const t = useSettings((s) => s.t);
  const edit = useLibrary((s) => s.edit);
  const { work } = item;
  const [title, setTitle] = useState(work.title);
  const [author, setAuthor] = useState(work.author ?? '');
  const [description, setDescription] = useState(work.description ?? '');
  /** undefined = unchanged, null = removed, Blob = new image. */
  const [cover, setCover] = useState<{ blob: Blob; url: string } | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileId = useId();

  // Revoke the preview URL when it is replaced or the dialog closes.
  useEffect(
    () => () => {
      if (cover) URL.revokeObjectURL(cover.url);
    },
    [cover],
  );

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await edit(work.id, {
        title,
        author,
        description,
        ...(cover !== undefined ? { cover: cover?.blob ?? null } : {}),
      });
      onClose();
    } catch (e) {
      if (!(e instanceof DomainError)) console.error(e);
      setError(e instanceof DomainError ? t(`error.${e.code}`) : t('edit.failed'));
    } finally {
      setSaving(false);
    }
  };

  const hasCover = cover === undefined ? work.coverId !== null : cover !== null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('edit.title')}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={saving || !title.trim()} onClick={() => void save()}>
            {t('edit.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-end gap-3">
          {cover ? (
            <Cover title={title} src={cover.url} className="w-24" />
          ) : cover === null ? (
            <Cover title={title} className="w-24" />
          ) : (
            <WorkCover work={{ ...work, title }} className="w-24" />
          )}
          <div className="flex flex-col gap-2">
            <label
              htmlFor={fileId}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 font-medium hover:bg-bg focus-within:ring-2 focus-within:ring-accent"
            >
              <ImagePlus size={18} aria-hidden="true" />
              {t('edit.chooseCover')}
              <input
                id={fileId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    void prepareCover(file).then((blob) => {
                      setCover({ blob, url: URL.createObjectURL(blob) });
                    });
                  }
                }}
              />
            </label>
            {hasCover && (
              <Button onClick={() => setCover(null)}>
                <ImageMinus size={18} aria-hidden="true" />
                {t('edit.removeCover')}
              </Button>
            )}
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t('edit.bookTitle')}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={LIMITS.title}
            required
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t('edit.author')}</span>
          <input
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            maxLength={LIMITS.author}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t('edit.description')}</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={LIMITS.description}
            rows={4}
            className={`${field} py-2`}
          />
        </label>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
