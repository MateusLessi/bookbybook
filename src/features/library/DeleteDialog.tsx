import type { LibraryItem } from '../../domain/types';
import { formatBytes } from '../../infrastructure/storage/storageStatus';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { usePlayer } from '../player/playerStore';
import { useSettings } from '../settings/settingsStore';
import { useLibrary } from './libraryStore';

export function DeleteDialog({ item, onClose }: { item: LibraryItem | null; onClose: () => void }) {
  const t = useSettings((s) => s.t);
  const remove = useLibrary((s) => s.remove);

  const confirm = async () => {
    if (!item) return;
    onClose();
    if (usePlayer.getState().current?.work.id === item.work.id) await usePlayer.getState().close();
    await remove(item.work.id);
  };

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      title={t('delete.title')}
      actions={
        <>
          <Button onClick={onClose} autoFocus>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" className="bg-danger! text-white!" onClick={() => void confirm()}>
            {t('library.delete')}
          </Button>
        </>
      }
    >
      {item && (
        <p>
          {t('library.deleteConfirm', { title: item.work.title })}{' '}
          <span className="text-muted">({formatBytes(item.totalSizeBytes)})</span>
        </p>
      )}
    </Dialog>
  );
}
