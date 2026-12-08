import { ArrowLeft, Headphones, Link2, List, Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hrefFor } from '../../app/router';
import { READER_FONT_OPTIONS } from '../../domain/settings';
import type { MessageKey } from '../../i18n/translate';
import { IconButton } from '../../ui/Button';
import { ProgressBar } from '../../ui/ProgressBar';
import { useLibrary } from '../library/libraryStore';
import { useSettings } from '../settings/settingsStore';
import { ChapterLinksDialog } from './ChapterLinksDialog';
import { EpubView } from './EpubView';
import { PdfView } from './PdfView';
import { currentChapterIndex, flushReading, readingFraction, useReader } from './readerStore';
import { TocDialog } from './TocDialog';
import { TxtView } from './TxtView';

export function ReaderScreen({ workId }: { workId: string }) {
  const t = useSettings((s) => s.t);
  const { settings, update } = useSettings();
  const reader = useReader();
  const item = useLibrary((s) => s.items.find((i) => i.work.id === workId));
  const [tocOpen, setTocOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void useReader.getState().open(workId);
  }, [workId]);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushReading();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushReading);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushReading);
      void useReader.getState().close();
    };
  }, []);

  const fontIndex = READER_FONT_OPTIONS.indexOf(
    settings.readerFontPercent as (typeof READER_FONT_OPTIONS)[number],
  );
  const setFont = (delta: number) => {
    const next =
      READER_FONT_OPTIONS[Math.min(READER_FONT_OPTIONS.length - 1, Math.max(0, fontIndex + delta))];
    if (next) void update({ readerFontPercent: next });
  };
  const chapter = reader.chapters[currentChapterIndex(reader)];
  const hasAudio = !!item?.audioEdition;

  const listen = async () => {
    const result = await reader.listenHere();
    setNotice(
      result === 'no-audio'
        ? t('reader.noAudio')
        : useReader.getState().approximate
          ? t('reader.approximate')
          : null,
    );
  };

  return (
    <section aria-labelledby="reader-title" className="flex flex-col gap-4">
      <header className="sticky top-0 z-10 -mx-5 flex items-center gap-1 border-b border-line bg-bg/95 px-3 py-2 backdrop-blur md:-mx-8 md:px-6">
        <IconButton label={t('reader.back')} onClick={() => (window.location.hash = hrefFor('library'))}>
          <ArrowLeft size={20} aria-hidden="true" />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 id="reader-title" className="truncate font-display text-lg">
            {item?.work.title ?? ''}
          </h1>
          {chapter && (
            <p className="truncate text-xs text-muted" data-testid="reader-chapter">
              {chapter.title}
            </p>
          )}
        </div>
        <IconButton label={t('reader.smaller')} onClick={() => setFont(-1)} disabled={fontIndex <= 0}>
          <Minus size={18} aria-hidden="true" />
        </IconButton>
        <IconButton
          label={t('reader.larger')}
          onClick={() => setFont(1)}
          disabled={fontIndex >= READER_FONT_OPTIONS.length - 1}
        >
          <Plus size={18} aria-hidden="true" />
        </IconButton>
        <IconButton
          label={t('reader.toc')}
          onClick={() => setTocOpen(true)}
          disabled={reader.chapters.length === 0}
        >
          <List size={20} aria-hidden="true" />
        </IconButton>
        {hasAudio && (
          <>
            <IconButton label={t('reader.links')} onClick={() => setLinksOpen(true)}>
              <Link2 size={18} aria-hidden="true" />
            </IconButton>
            <IconButton label={t('reader.listenHere')} onClick={() => void listen()} variant="primary">
              <Headphones size={20} aria-hidden="true" />
            </IconButton>
          </>
        )}
      </header>

      {notice && (
        <p role="status" className="rounded-xl bg-surface-2 px-4 py-2 text-sm">
          {notice}
        </p>
      )}

      <div className="mx-auto w-full max-w-2xl">
        {reader.loading && <p className="text-muted">{t('reader.loading')}</p>}
        {reader.error && (
          <p role="alert" className="text-danger">
            {t(`error.${reader.error}` as MessageKey, { name: reader.document?.originalName ?? '' })}
          </p>
        )}
        {reader.data && reader.document?.format === 'txt' && <TxtView data={reader.data} />}
        {reader.data && reader.document?.format === 'epub' && <EpubView data={reader.data} />}
        {reader.data && reader.document?.format === 'pdf' && <PdfView data={reader.data} />}
      </div>

      <div className="sticky bottom-24 z-10 mx-auto w-full max-w-2xl md:bottom-4" aria-hidden="true">
        <ProgressBar value={readingFraction(reader)} />
      </div>

      <TocDialog open={tocOpen} onClose={() => setTocOpen(false)} />
      {linksOpen && <ChapterLinksDialog workId={workId} onClose={() => setLinksOpen(false)} />}
    </section>
  );
}
