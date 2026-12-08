import { useEffect, useState } from 'react';
import { chapterName, loadChapterMap, saveOverride, type ChapterMap } from '../../application/chapterLinks';
import { container } from '../../app/container';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useSettings } from '../settings/settingsStore';
import { useReader } from './readerStore';

/** Lets the user correct which text chapter each audio chapter corresponds to. */
export function ChapterLinksDialog({ workId, onClose }: { workId: string; onClose: () => void }) {
  const t = useSettings((s) => s.t);
  const chapters = useReader((s) => s.chapters);
  const [map, setMap] = useState<ChapterMap | null>(null);

  useEffect(() => {
    void loadChapterMap(workId, chapters, container).then(setMap);
  }, [workId, chapters]);

  const single = map?.audioFiles.length === 1;

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('links.title')}
      actions={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      {!map ? (
        <p className="text-muted">{t('reader.loading')}</p>
      ) : single ? (
        <p>{t('links.single')}</p>
      ) : (
        <>
          <p className="mb-3 text-muted">{t('links.hint')}</p>
          <ol className="flex max-h-[55vh] flex-col gap-2 overflow-auto" data-testid="chapter-links">
            {map.audioFiles.map((file, i) => (
              <li key={file.id}>
                <label className="flex flex-col gap-1">
                  <span className="truncate text-sm font-medium">
                    {i + 1}. {chapterName(file)}
                  </span>
                  <select
                    value={map.mapping[i] ?? 0}
                    onChange={(e) => {
                      void saveOverride(workId, map, i, Number(e.target.value), container).then(setMap);
                    }}
                    className="min-h-11 rounded-xl border border-line bg-bg px-3"
                  >
                    {chapters.map((c, j) => (
                      <option key={`${String(j)}-${c.title}`} value={j}>
                        {c.title}
                        {map.auto[i] === j && map.mapping[i] !== j ? ` (${t('links.suggested')})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ol>
        </>
      )}
    </Dialog>
  );
}
