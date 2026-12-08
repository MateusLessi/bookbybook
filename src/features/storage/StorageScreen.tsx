import { useCallback, useEffect, useState } from 'react';
import { container } from '../../app/container';
import { Button } from '../../ui/Button';
import { WorkCover } from '../covers/WorkCover';
import {
  formatBytes,
  readStorageStatus,
  requestPersistentStorage,
  type StorageStatus,
} from '../../infrastructure/storage/storageStatus';
import { useLibrary } from '../library/libraryStore';
import { useSettings } from '../settings/settingsStore';

export function StorageScreen() {
  const t = useSettings((s) => s.t);
  const items = useLibrary((s) => s.items);
  const [status, setStatus] = useState<StorageStatus | null>(null);

  const refresh = useCallback(async () => {
    setStatus(await readStorageStatus());
  }, []);
  useEffect(() => {
    let alive = true;
    void readStorageStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, [items]);

  const persisted =
    status?.persisted === true
      ? t('storage.persisted.yes')
      : status?.persisted === false
        ? t('storage.persisted.no')
        : t('storage.persisted.unknown');
  const usage = status?.usageBytes ?? null;
  const quota = status?.quotaBytes ?? null;

  return (
    <section aria-labelledby="storage-title" className="flex max-w-2xl flex-col gap-6">
      <h1 id="storage-title" className="font-display text-3xl">
        {t('storage.title')}
      </h1>

      <dl className="grid gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-[max-content_1fr] sm:gap-x-6">
        <dt className="text-sm text-muted">{t('storage.backend')}</dt>
        <dd data-testid="storage-backend">
          {container.fileStore.backend === 'opfs'
            ? t('storage.backend.opfs')
            : t('storage.backend.indexeddb')}
        </dd>
        <dt className="text-sm text-muted">{t('storage.persisted')}</dt>
        <dd className="flex flex-wrap items-center gap-3" data-testid="storage-persisted">
          {persisted}
          {status?.persisted === false && (
            <Button
              onClick={() => {
                void requestPersistentStorage().then(refresh);
              }}
            >
              {t('storage.request')}
            </Button>
          )}
        </dd>
        <dt className="text-sm text-muted">{t('storage.usage')}</dt>
        <dd>
          {formatBytes(usage)} / {formatBytes(quota)}
          {usage !== null && quota ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div
                className="h-full bg-progress"
                style={{ width: `${Math.max(1, (usage / quota) * 100)}%` }}
              />
            </div>
          ) : null}
        </dd>
      </dl>

      {status?.persisted !== true && <p className="text-sm text-muted">{t('storage.warning')}</p>}

      {items.length > 0 && (
        <div>
          <h2 className="mb-3 font-medium">{t('storage.books')}</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {[...items]
              .sort((a, b) => b.totalSizeBytes - a.totalSizeBytes)
              .map((item) => (
                <li key={item.work.id} className="flex items-center gap-3 px-4 py-3">
                  <WorkCover work={item.work} size="sm" className="w-9 rounded-md" />
                  <span className="min-w-0 flex-1 truncate">{item.work.title}</span>
                  <span className="text-sm text-muted tabular-nums">{formatBytes(item.totalSizeBytes)}</span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
