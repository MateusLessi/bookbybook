import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { decodeText, splitTxt } from '../../domain/reading';
import { useSettings } from '../settings/settingsStore';
import { useReader } from './readerStore';
import { SectionNav } from './SectionNav';
import { scrollToFraction, useReportScroll } from './useSectionScroll';

export function TxtView({ data }: { data: Uint8Array }) {
  const t = useSettings((s) => s.t);
  const fontPercent = useSettings((s) => s.settings.readerFontPercent);
  const { target, setStructure, report, goTo } = useReader();
  const sections = useMemo(() => splitTxt(decodeText(data), (n) => t('reader.part', { n })), [data, t]);
  // Section follows navigation targets ("adjust state while rendering", no effect cascade).
  const [shown, setShown] = useState({ seq: -1, section: 0 });
  if (target && target.seq !== shown.seq) {
    setShown({ seq: target.seq, section: Math.min(Math.max(0, target.section), sections.length - 1) });
  }
  const section = shown.section;
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    setStructure(
      sections.map((s, i) => ({ title: s.title, section: i, depth: 0 })),
      sections.length,
    );
  }, [sections, setStructure]);

  useLayoutEffect(() => {
    if (!target || target.seq !== shown.seq) return;
    if (ref.current) scrollToFraction(ref.current, target.offset);
    report({ section: shown.section, offset: target.offset });
  }, [target, shown, report]);

  useReportScroll(ref, section, report, true);
  const current = sections[section];

  return (
    <div>
      <article
        ref={ref}
        lang="und"
        data-testid="reader-text"
        className="font-serif leading-relaxed"
        style={{ fontSize: `${String(fontPercent * 0.01 * 1.125)}rem` }}
      >
        <h2 className="mb-6 font-display text-2xl">{current?.title}</h2>
        {current?.paragraphs.map((p, i) => (
          <p key={i} className="mb-4 whitespace-pre-line">
            {p}
          </p>
        ))}
      </article>
      <SectionNav section={section} count={sections.length} onGo={(s) => goTo({ section: s, offset: 0 })} />
    </div>
  );
}
