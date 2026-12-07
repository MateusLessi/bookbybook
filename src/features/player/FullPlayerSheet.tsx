import { ChevronDown } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { IconButton } from '../../ui/Button';
import { useSettings } from '../settings/settingsStore';
import { PlayerView } from './PlayerView';
import { usePlayer } from './playerStore';

/** Full-screen player for phones. A modal dialog: focus moves in, Escape closes. */
export function FullPlayerSheet() {
  const t = useSettings((s) => s.t);
  const expanded = usePlayer((s) => s.expanded);
  const hasCurrent = usePlayer((s) => s.current !== null);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (expanded && hasCurrent && !dialog.open) dialog.showModal();
    if ((!expanded || !hasCurrent) && dialog.open) dialog.close();
  }, [expanded, hasCurrent]);

  return (
    <dialog
      ref={ref}
      onClose={() => setExpanded(false)}
      aria-label={t('player.nowPlaying')}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-black/40"
    >
      <div className="mx-auto flex h-full max-w-md flex-col overflow-y-auto px-6 pt-[max(env(safe-area-inset-top),1rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="flex items-center justify-between">
          <IconButton label={t('player.collapse')} onClick={() => setExpanded(false)}>
            <ChevronDown size={24} aria-hidden="true" />
          </IconButton>
          <span className="text-xs tracking-wide text-muted uppercase">{t('player.nowPlaying')}</span>
          <span className="size-11" />
        </div>
        <PlayerView className="my-auto" />
      </div>
    </dialog>
  );
}
