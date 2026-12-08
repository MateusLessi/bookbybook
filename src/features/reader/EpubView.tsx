import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EpubError, openEpub, type EpubBook } from '../../infrastructure/text/epub';
import { EpubResources, renderSection } from '../../infrastructure/text/epubSection';
import { useDarkTheme } from '../../ui/useDarkTheme';
import { useSettings } from '../settings/settingsStore';
import { useReader, type ReaderTarget } from './readerStore';
import { SectionNav } from './SectionNav';
import { absoluteTop, scrollToFraction, useReportScroll } from './useSectionScroll';

export function EpubView({ data }: { data: Uint8Array }) {
  const t = useSettings((s) => s.t);
  const parsed = useMemo((): { book: EpubBook } | { error: string } => {
    try {
      return { book: openEpub(data) };
    } catch (error) {
      return { error: error instanceof EpubError && error.message === 'drm' ? 'drm' : 'invalid' };
    }
  }, [data]);
  if ('error' in parsed) {
    return (
      <p role="alert" className="text-danger">
        {parsed.error === 'drm' ? t('reader.drm') : t('reader.invalid')}
      </p>
    );
  }
  return <EpubBookView book={parsed.book} />;
}

function EpubBookView({ book }: { book: EpubBook }) {
  const fontPercent = useSettings((s) => s.settings.readerFontPercent);
  const t = useSettings((s) => s.t);
  const dark = useDarkTheme();
  const { target, setStructure, report, goTo } = useReader();
  const resources = useMemo(() => new EpubResources(book), [book]);
  const [shown, setShown] = useState({ seq: -1, section: 0 });
  const [height, setHeight] = useState(0);
  if (target && target.seq !== shown.seq) {
    const next = Math.min(Math.max(0, target.section), book.spine.length - 1);
    if (next !== shown.section) setHeight(0);
    setShown({ seq: target.seq, section: next });
  }
  const section = shown.section;
  const frameRef = useRef<HTMLIFrameElement>(null);
  /** Where to scroll once the section's iframe has loaded. */
  const pending = useRef<ReaderTarget | null>(null);

  useEffect(() => () => resources.dispose(), [resources]);
  useLayoutEffect(() => {
    setStructure(book.toc, book.spine.length);
  }, [book, setStructure]);

  useLayoutEffect(() => {
    if (!target || target.seq !== shown.seq) return;
    pending.current = { ...target, section: shown.section };
    // Same section already loaded: scroll now; otherwise the iframe's onLoad does it.
    if (height > 0) applyPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on new targets
  }, [shown.seq]);

  const html = useMemo(
    () => renderSection(book, section, resources, { fontSizePercent: fontPercent, dark }),
    [book, section, resources, fontPercent, dark],
  );

  function applyPending() {
    const frame = frameRef.current;
    const want = pending.current;
    if (!frame || !want) return;
    pending.current = null;
    const el = want.fragment ? frame.contentDocument?.getElementById(want.fragment) : null;
    if (el) {
      window.scrollTo({ top: absoluteTop(frame) + el.getBoundingClientRect().top - 16, behavior: 'instant' });
    } else {
      scrollToFraction(frame, want.offset);
    }
    report({ section: want.section, offset: want.offset });
  }

  const onLoad = () => {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!frame || !doc) return;
    const fit = () => {
      setHeight(Math.ceil(doc.documentElement.scrollHeight));
    };
    fit();
    new ResizeObserver(fit).observe(doc.body);
    doc.querySelectorAll('img').forEach((img) => {
      img.addEventListener('load', fit);
    });
    // Links: handled here (the sandbox runs no scripts inside the book).
    doc.addEventListener('click', (e) => {
      const a = (e.target as Element | null)?.closest('a');
      if (!a) return;
      e.preventDefault();
      const external = a.getAttribute('data-bbb-external');
      if (external) {
        window.open(external, '_blank', 'noopener,noreferrer');
        return;
      }
      const href = a.getAttribute('data-bbb-href');
      if (!href) return;
      const [path, fragment] = href.split('#');
      const index = book.spine.findIndex((s) => s.path === path);
      if (index >= 0) goTo({ section: index, offset: 0, ...(fragment ? { fragment } : {}) });
    });
    requestAnimationFrame(applyPending);
  };

  useReportScroll(frameRef, section, report, height > 0);

  return (
    <div>
      <iframe
        key={`${String(section)}-${String(fontPercent)}-${String(dark)}`}
        ref={frameRef}
        title={t('reader.content')}
        sandbox="allow-same-origin"
        srcDoc={html}
        onLoad={onLoad}
        data-testid="reader-epub"
        className="block w-full border-0"
        style={{ height: height > 0 ? `${String(height)}px` : '70vh' }}
      />
      <SectionNav section={section} count={book.spine.length} onGo={(s) => goTo({ section: s, offset: 0 })} />
    </div>
  );
}
