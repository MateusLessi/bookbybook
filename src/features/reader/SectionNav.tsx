import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../ui/Button';
import { useSettings } from '../settings/settingsStore';

/** Previous/next section buttons shown under the text. */
export function SectionNav({
  section,
  count,
  onGo,
}: {
  section: number;
  count: number;
  onGo: (section: number) => void;
}) {
  const t = useSettings((s) => s.t);
  return (
    <nav
      aria-label={t('reader.sections')}
      className="mt-10 flex items-center justify-between gap-3 border-t border-line pt-6"
    >
      <Button disabled={section <= 0} onClick={() => onGo(section - 1)}>
        <ChevronLeft size={18} aria-hidden="true" />
        {t('reader.previous')}
      </Button>
      <span className="text-xs text-muted tabular-nums">
        {section + 1} / {count}
      </span>
      <Button variant="primary" disabled={section >= count - 1} onClick={() => onGo(section + 1)}>
        {t('reader.next')}
        <ChevronRight size={18} aria-hidden="true" />
      </Button>
    </nav>
  );
}
