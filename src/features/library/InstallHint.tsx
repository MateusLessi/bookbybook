import { Share, X } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '../../ui/Button';
import { useSettings } from '../settings/settingsStore';

const DISMISSED_KEY = 'bookbybook.installHintDismissed';

/**
 * iOS has no install prompt, and Safari tabs and Home Screen apps have
 * separate storage. Show how to install *before* the first import.
 */
export function InstallHint() {
  const t = useSettings((s) => s.t);
  const [visible, setVisible] = useState(() => isIosBrowserTab() && !dismissed());
  if (!visible) return null;
  return (
    <aside
      className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-sm"
      aria-label={t('install.title')}
    >
      <Share size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-progress" />
      <div className="flex-1">
        <p className="font-medium">{t('install.title')}</p>
        <p className="text-muted">{t('install.ios')}</p>
      </div>
      <IconButton
        label={t('common.close')}
        className="size-8"
        onClick={() => {
          try {
            localStorage.setItem(DISMISSED_KEY, '1');
          } catch {
            /* ignore */
          }
          setVisible(false);
        }}
      >
        <X size={16} aria-hidden="true" />
      </IconButton>
    </aside>
  );
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** iPhone/iPad (iPadOS reports as Mac with touch) running in a browser tab, not installed. */
function isIosBrowserTab(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}
