import { X } from 'lucide-react';
import { useLibrary } from '../features/library/libraryStore';
import { usePlayer } from '../features/player/playerStore';
import { useSettings } from '../features/settings/settingsStore';
import { useSync } from '../features/sync/syncStore';
import { formatClock } from '../domain/progress';
import { Button } from '../ui/Button';
import type { MessageKey } from '../i18n/translate';
import { IconButton } from '../ui/Button';

/** Import results and player errors. role=status/alert so screen readers announce them. */
export function Toasts() {
  const t = useSettings((s) => s.t);
  const lastImport = useLibrary((s) => s.lastImport);
  const dismiss = useLibrary((s) => s.dismissImportResult);
  const playerError = usePlayer((s) => s.error);
  const dismissPlayerError = usePlayer((s) => s.dismissError);
  const offer = useSync((s) => s.offer);
  const chapters = usePlayer((s) => s.chapters);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-30 flex flex-col items-center gap-2 px-4">
      {lastImport && (
        <div
          role="status"
          className="pointer-events-auto flex max-w-lg items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-lg"
        >
          <div className="flex-1">
            {lastImport.imported > 0 && <p>{t('library.importDone', { count: lastImport.imported })}</p>}
            {lastImport.failures.map((f) => (
              <p key={f.name} className="text-danger">
                {t(`error.${f.code}` as MessageKey, { name: f.name })}
              </p>
            ))}
          </div>
          <IconButton label={t('common.close')} onClick={dismiss} className="size-8">
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
      )}
      {offer && (
        <div
          role="status"
          className="pointer-events-auto flex max-w-lg flex-col gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-lg"
        >
          <p>
            {t('sync.offer', {
              position: formatClock(offer.positionSec),
              chapter: chapterNumber(chapters, offer.fileId),
            })}
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => useSync.getState().dismissOffer()}>
              {t('sync.offerStay')}
            </Button>
            <Button type="button" variant="primary" onClick={() => void useSync.getState().acceptOffer()}>
              {t('sync.offerGo')}
            </Button>
          </div>
        </div>
      )}
      {playerError && (
        <div
          role="alert"
          className="pointer-events-auto flex max-w-lg items-start gap-3 rounded-2xl border border-danger bg-surface px-4 py-3 text-sm text-danger shadow-lg"
        >
          <p className="flex-1">{t(`error.${playerError.code}` as MessageKey, { name: playerError.name })}</p>
          <IconButton label={t('common.close')} onClick={dismissPlayerError} className="size-8">
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </div>
  );
}

function chapterNumber(chapters: { fileId: string }[], fileId: string): number {
  const i = chapters.findIndex((c) => c.fileId === fileId);
  return i < 0 ? 1 : i + 1;
}
