import {
  Bookmark as BookmarkIcon,
  HardDrive,
  Library,
  Settings as SettingsIcon,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { BookmarkDialog } from '../features/bookmarks/BookmarkDialog';
import { BookmarksScreen } from '../features/bookmarks/BookmarksScreen';
import { ImportDialog } from '../features/library/ImportDialog';
import { LibraryScreen } from '../features/library/LibraryScreen';
import { useLibrary } from '../features/library/libraryStore';
import { FullPlayerSheet } from '../features/player/FullPlayerSheet';
import { ReaderScreen } from '../features/reader/ReaderScreen';
import { MiniPlayer } from '../features/player/MiniPlayer';
import { PlayerView } from '../features/player/PlayerView';
import { usePlayer } from '../features/player/playerStore';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { useSettings } from '../features/settings/settingsStore';
import { useSync } from '../features/sync/syncStore';
import { StorageScreen } from '../features/storage/StorageScreen';
import type { MessageKey } from '../i18n/translate';
import { cx } from '../ui/cx';
import { useMediaQuery, useOnline } from '../ui/useMediaQuery';
import { hrefFor, useLocation, useRoute, type Route } from './router';
import { Toasts } from './Toasts';

const NAV: { route: Route; label: MessageKey; icon: ReactNode }[] = [
  { route: 'library', label: 'nav.library', icon: <Library size={22} aria-hidden="true" /> },
  { route: 'bookmarks', label: 'nav.bookmarks', icon: <BookmarkIcon size={22} aria-hidden="true" /> },
  { route: 'storage', label: 'nav.storage', icon: <HardDrive size={22} aria-hidden="true" /> },
  { route: 'settings', label: 'nav.settings', icon: <SettingsIcon size={22} aria-hidden="true" /> },
];

/**
 * Responsive shell:
 * - phone (< 768 px): top bar, bottom navigation, mini player + full-screen sheet;
 * - tablet portrait (768–1023 px): side navigation, mini player + sheet;
 * - tablet landscape / desktop (≥ 1024 px): side navigation, library and player side by side.
 */
export function App() {
  const t = useSettings((s) => s.t);
  const route = useRoute();
  const location = useLocation();
  const sideNav = useMediaQuery('(min-width: 768px)');
  const wide = useMediaQuery('(min-width: 1024px)');
  const hasCurrent = usePlayer((s) => s.current !== null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!audioRef.current) return;
    return usePlayer.getState().attach(audioRef.current);
  }, []);
  useEffect(() => {
    void useSettings.getState().load();
    void useLibrary.getState().refresh();
    void useSync.getState().start();
  }, []);
  useEffect(() => {
    if (wide) usePlayer.getState().setExpanded(false);
  }, [wide]);
  useKeyboardShortcuts();

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    useLibrary.getState().requestImport(files);
  };

  return (
    <div
      className="flex min-h-dvh"
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes('Files')) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2"
      >
        {t('nav.library')}
      </a>
      {sideNav && <SideNav route={route} />}

      <div className="flex min-w-0 flex-1 flex-col">
        {!sideNav && <TopBar />}
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pt-4 pb-40 md:px-8 md:pt-8">
          {location.route === 'read' && <ReaderScreen workId={location.workId} />}
          {location.route === 'library' && <LibraryScreen />}
          {route === 'bookmarks' && <BookmarksScreen />}
          {route === 'storage' && <StorageScreen />}
          {route === 'settings' && <SettingsScreen />}
        </main>
        {!wide && (
          <div className="fixed inset-x-0 bottom-0 z-20 md:left-56">
            <MiniPlayer />
            {!sideNav && <BottomNav route={route} />}
          </div>
        )}
      </div>

      {wide && hasCurrent && (
        <aside
          aria-label={t('player.nowPlaying')}
          className="sticky top-0 flex h-dvh w-96 shrink-0 flex-col border-l border-line bg-surface px-8 py-10"
        >
          <p className="mb-6 text-xs tracking-wide text-muted uppercase">{t('player.nowPlaying')}</p>
          <PlayerView />
        </aside>
      )}
      {!wide && <FullPlayerSheet />}

      <Toasts />
      <ImportDialog />
      <BookmarkDialog />
      <audio ref={audioRef} data-testid="audio" className="hidden" />

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-navy/70 text-cream">
          <p className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-cream px-8 py-6 text-lg">
            <Upload aria-hidden="true" /> {t('library.dropHint')}
          </p>
        </div>
      )}
    </div>
  );
}

function Logo() {
  const t = useSettings((s) => s.t);
  return (
    <span className="flex items-center gap-2 font-display text-xl font-semibold">
      <img
        src={`${import.meta.env.BASE_URL}icon-192.png`}
        alt=""
        width={32}
        height={32}
        className="rounded-lg dark:bg-cream dark:p-0.5"
      />
      {t('app.name')}
    </span>
  );
}

function NetworkBadge() {
  const t = useSettings((s) => s.t);
  const online = useOnline();
  return (
    <span
      data-testid="network"
      className={cx(
        'inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-xs',
        online ? 'text-muted' : 'text-accent',
      )}
    >
      {!online && <WifiOff size={12} aria-hidden="true" />}
      {online ? t('network.online') : t('network.offline')}
    </span>
  );
}

function TopBar() {
  return (
    <header className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),1rem)] pb-2">
      <Logo />
      <NetworkBadge />
    </header>
  );
}

function SideNav({ route }: { route: Route }) {
  const t = useSettings((s) => s.t);
  return (
    <nav
      aria-label={t('nav.main')}
      className="sticky top-0 flex h-dvh w-56 shrink-0 flex-col gap-8 border-r border-line px-4 py-8"
    >
      <div className="px-2">
        <Logo />
      </div>
      <ul className="flex flex-col gap-1">
        {NAV.map((item) => (
          <li key={item.route}>
            <a
              href={hrefFor(item.route)}
              aria-current={route === item.route ? 'page' : undefined}
              className={cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm',
                route === item.route
                  ? 'bg-surface-2 font-medium text-ink'
                  : 'text-muted hover:bg-surface-2 hover:text-ink',
              )}
            >
              {item.icon}
              {t(item.label)}
            </a>
          </li>
        ))}
      </ul>
      <div className="mt-auto px-2">
        <NetworkBadge />
      </div>
    </nav>
  );
}

function BottomNav({ route }: { route: Route }) {
  const t = useSettings((s) => s.t);
  return (
    <nav
      aria-label={t('nav.main')}
      className="border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-3">
        {NAV.map((item) => (
          <li key={item.route}>
            <a
              href={hrefFor(item.route)}
              aria-current={route === item.route ? 'page' : undefined}
              className={cx(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem]',
                route === item.route ? 'text-accent' : 'text-muted',
              )}
            >
              {item.icon}
              {t(item.label)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Desktop shortcuts: Space play/pause, ←/→ skip. Ignored while typing or on form controls. */
function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, select, textarea, button, a, [contenteditable="true"]')) return;
      const player = usePlayer.getState();
      if (!player.current) return;
      if (e.code === 'Space') {
        e.preventDefault();
        player.toggle();
      } else if (e.key === 'ArrowLeft') player.skip(-1);
      else if (e.key === 'ArrowRight') player.skip(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
