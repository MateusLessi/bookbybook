import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Dialog } from '../../ui/Dialog';
import { useSettings } from '../settings/settingsStore';
import { currentChapterIndex, useReader } from './readerStore';

export function TocDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useSettings((s) => s.t);
  const reader = useReader();
  const current = currentChapterIndex(reader);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('reader.toc')}
      actions={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <ol className="max-h-[60vh] overflow-auto">
        {reader.chapters.map((c, i) => (
          <li key={`${String(i)}-${c.title}`}>
            <button
              type="button"
              aria-current={i === current ? 'true' : undefined}
              onClick={() => {
                reader.goToChapter(i);
                onClose();
              }}
              className={cx(
                'flex min-h-11 w-full items-center rounded-xl px-2 text-left hover:bg-surface-2',
                i === current && 'font-medium text-accent',
              )}
              style={{ paddingLeft: `${String(0.5 + c.depth)}rem` }}
            >
              {c.title}
            </button>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
