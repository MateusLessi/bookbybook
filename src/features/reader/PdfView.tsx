import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { TextLocation } from '../../domain/types';
import { loadPdf } from '../../infrastructure/text/pdf';
import { useSettings } from '../settings/settingsStore';
import { useReader, type ReaderChapter } from './readerStore';
import { absoluteTop } from './useSectionScroll';

/** Keeps rendered canvases only near the viewport, so long PDFs don't exhaust memory on phones. */
const RENDER_MARGIN = '1500px 0px';

interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items: OutlineNode[];
}

async function chaptersOf(doc: PDFDocumentProxy, pageLabel: (n: number) => string): Promise<ReaderChapter[]> {
  const outline = ((await doc.getOutline()) as unknown as OutlineNode[] | null) ?? [];
  const out: ReaderChapter[] = [];
  const walk = async (nodes: OutlineNode[], depth: number) => {
    for (const node of nodes) {
      try {
        const dest: unknown[] | null =
          typeof node.dest === 'string'
            ? ((await doc.getDestination(node.dest)) as unknown[] | null)
            : node.dest;
        const ref = dest?.[0];
        const page =
          typeof ref === 'number'
            ? ref
            : ref
              ? await doc.getPageIndex(ref as Parameters<typeof doc.getPageIndex>[0])
              : -1;
        if (page >= 0 && node.title.trim()) out.push({ title: node.title.trim(), section: page, depth });
      } catch {
        // Broken outline entry: skip it.
      }
      if (depth < 2) await walk(node.items, depth + 1);
    }
  };
  await walk(outline, 0);
  if (out.length > 0) return out;
  return Array.from({ length: doc.numPages }, (_, i) => ({ title: pageLabel(i + 1), section: i, depth: 0 }));
}

export function PdfView({ data }: { data: Uint8Array }) {
  const t = useSettings((s) => s.t);
  const zoom = useSettings((s) => s.settings.readerFontPercent) / 100;
  const { target, setStructure, report } = useReader();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.294); // US Letter until page 1 is measured
  const [error, setError] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const pages = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let alive = true;
    let close: (() => Promise<void>) | null = null;
    // pdf.js may transfer the buffer to its worker: give it a copy.
    void loadPdf(data.slice())
      .then(async (pdf) => {
        close = pdf.close;
        if (!alive) return void pdf.close();
        const first = await pdf.doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setRatio(vp.height / vp.width);
        setStructure(await chaptersOf(pdf.doc, (n) => t('reader.page', { n })), pdf.doc.numPages);
        setDoc(pdf.doc);
      })
      .catch((e: unknown) => {
        console.error(e);
        setError(true);
      });
    return () => {
      alive = false;
      void close?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per document
  }, [data]);

  // Jump to targets once pages exist.
  useLayoutEffect(() => {
    if (!doc || !target) return;
    const page = pages.current[Math.min(Math.max(0, target.section), doc.numPages - 1)];
    if (!page) return;
    window.scrollTo({ top: absoluteTop(page) + target.offset * page.offsetHeight - 8, behavior: 'instant' });
    report({ section: target.section, offset: target.offset });
  }, [doc, target, report]);

  // Report the page at the top of the viewport.
  useEffect(() => {
    if (!doc) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // The page is the one under a probe a bit below the top, so a page that
        // grows slightly as it renders (A4 vs Letter) does not flip it back.
        const y = window.scrollY + 8;
        const probe = window.scrollY + Math.min(200, window.innerHeight / 3);
        let found: TextLocation = { section: 0, offset: 0 };
        pages.current.forEach((p, i) => {
          if (p && absoluteTop(p) <= probe) {
            const offset = (y - absoluteTop(p)) / p.offsetHeight;
            found = { section: i, offset: Math.min(1, Math.max(0, offset)) };
          }
        });
        report(found);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [doc, report]);

  // Render pages near the viewport, release far ones.
  useEffect(() => {
    if (!doc) return;
    const tasks = new Map<Element, { cancel: () => void }>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLDivElement;
          const canvas = el.querySelector('canvas');
          if (!canvas) continue;
          if (!entry.isIntersecting) {
            tasks.get(el)?.cancel();
            tasks.delete(el);
            canvas.width = 0;
            canvas.height = 0;
            el.dataset.rendered = '';
            continue;
          }
          if (el.dataset.rendered) continue;
          el.dataset.rendered = '1';
          const index = Number(el.dataset.page);
          void doc.getPage(index + 1).then((page) => {
            const width = el.clientWidth;
            const base = page.getViewport({ scale: 1 });
            const scale = (width / base.width) * Math.min(2, window.devicePixelRatio || 1);
            const viewport = page.getViewport({ scale });
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            el.style.aspectRatio = `${String(base.width)} / ${String(base.height)}`;
            const task = page.render({ canvas, viewport });
            tasks.set(el, task);
            task.promise.catch(() => undefined);
          });
        }
      },
      { rootMargin: RENDER_MARGIN },
    );
    pages.current.forEach((p) => {
      if (p) observer.observe(p);
    });
    return () => {
      observer.disconnect();
      tasks.forEach((task) => {
        task.cancel();
      });
    };
  }, [doc, zoom]);

  if (error) {
    return (
      <p role="alert" className="text-danger">
        {t('reader.invalid')}
      </p>
    );
  }
  if (!doc) return <p className="text-muted">{t('reader.loading')}</p>;

  return (
    <div
      ref={container}
      className="mx-auto flex flex-col gap-3"
      style={{ maxWidth: `${String(48 * zoom)}rem` }}
      data-testid="reader-pdf"
    >
      {Array.from({ length: doc.numPages }, (_, i) => (
        <div
          key={`${String(i)}-${String(zoom)}`}
          ref={(el) => {
            pages.current[i] = el;
          }}
          data-page={i}
          role="img"
          aria-label={t('reader.page', { n: i + 1 })}
          className="w-full overflow-hidden rounded bg-white shadow-sm"
          style={{ aspectRatio: `1 / ${String(ratio)}` }}
        >
          <canvas className="block h-full w-full" />
        </div>
      ))}
    </div>
  );
}
