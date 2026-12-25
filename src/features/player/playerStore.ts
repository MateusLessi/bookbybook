import { create } from 'zustand';
import { container } from '../../app/container';
import { SleepTimer, type SleepTimerState } from '../../application/sleepTimer';
import { PlayerController } from '../../application/playerController';
import { DomainError, type DomainErrorCode } from '../../domain/errors';
import type { AudioEngine, AudioEngineSnapshot } from '../../domain/ports';
import type { AudioFile, LibraryItem, Work } from '../../domain/types';
import { bindMediaSession, type MediaMetadataInfo } from '../../infrastructure/audio/mediaSession';
import { coverUrl } from '../covers/coverUrls';
import { HtmlAudioEngine } from '../../infrastructure/audio/htmlAudioEngine';
import { useLibrary } from '../library/libraryStore';
import { useSettings } from '../settings/settingsStore';

const IDLE: AudioEngineSnapshot = { playing: false, positionSec: 0, durationSec: null, playbackRate: 1 };

export interface ChapterInfo {
  fileId: string;
  name: string;
  durationSec: number | null;
}

interface PlayerState {
  current: LibraryItem | null;
  snapshot: AudioEngineSnapshot;
  chapters: ChapterInfo[];
  chapterIndex: number;
  error: { code: DomainErrorCode | 'generic'; name: string } | null;
  expanded: boolean;
  attach: (audio: HTMLAudioElement) => () => void;
  open: (item: LibraryItem) => Promise<void>;
  close: () => Promise<void>;
  toggle: () => void;
  skip: (direction: -1 | 1) => void;
  seek: (positionSec: number) => void;
  setRate: (rate: number) => void;
  previousChapter: () => Promise<void>;
  nextChapter: () => Promise<void>;
  goToChapter: (index: number) => Promise<void>;
  /** Opens the book if needed and jumps to a chapter position (bookmarks). */
  jumpTo: (item: LibraryItem, fileId: string, positionSec: number) => Promise<void>;
  sleep: SleepTimerState;
  /** minutes, 'end-of-chapter', or null to turn the timer off. */
  setSleepTimer: (choice: number | 'end-of-chapter' | null) => void;
  /** Where playback is now, for creating a bookmark. */
  position: () => { workId: string; editionId: string; fileId: string; positionSec: number } | null;
  setExpanded: (expanded: boolean) => void;
  dismissError: () => void;
}

let engine: AudioEngine | null = null;
let controller: PlayerController | null = null;
let unbindMediaSession: (() => void) | null = null;
let sleepTimer: SleepTimer | null = null;

const toInfo = (files: readonly AudioFile[]): ChapterInfo[] =>
  files.map((f) => ({
    fileId: f.id,
    name: f.originalName.replace(/\.[^.]+$/, ''),
    durationSec: f.durationSec,
  }));

/** Title, author and artwork for the OS media controls: the book's cover when it has one, else the app icon. */
export async function mediaMetadataOf(work: Work): Promise<MediaMetadataInfo> {
  const cover = work.coverId ? await coverUrl(work.coverId, (id) => container.covers.get(id)) : null;
  return {
    title: work.title,
    artist: work.author,
    artwork: cover
      ? { src: cover }
      : { src: `${import.meta.env.BASE_URL}icon-512.png`, sizes: '512x512', type: 'image/png' },
  };
}

function errorOf(error: unknown): PlayerState['error'] {
  if (!(error instanceof DomainError)) console.error(error);
  return error instanceof DomainError
    ? { code: error.code, name: error.fileName ?? '' }
    : { code: 'generic', name: '' };
}

export const usePlayer = create<PlayerState>((set, get) => ({
  current: null,
  snapshot: IDLE,
  chapters: [],
  chapterIndex: 0,
  error: null,
  expanded: false,
  sleep: { mode: 'off' },

  attach(audio) {
    const e = new HtmlAudioEngine(audio);
    engine = e;
    controller = new PlayerController(
      {
        engine: e,
        library: container.library,
        playback: container.playback,
        fileStoreFor: container.fileStoreFor,
        clock: container.clock,
      },
      {
        onProgressSaved: () => void useLibrary.getState().refresh(),
        onChapterChange: (index, files) => {
          set({ chapterIndex: index, chapters: toInfo(files) });
        },
        onError: (error) => {
          set({ error: errorOf(error) });
        },
        onStoppedAtChapterEnd: () => sleepTimer?.chapterEndReached(),
      },
    );
    const ctrl = controller;
    sleepTimer = new SleepTimer(
      {
        engine: e,
        now: () => Date.now(),
        every: (ms, fn) => {
          const id = window.setInterval(fn, ms);
          return () => {
            window.clearInterval(id);
          };
        },
        stopAtChapterEnd: (on) => {
          ctrl.stopAtChapterEnd = on;
        },
      },
      (sleep) => {
        set({ sleep });
      },
    );
    const refresh = () => {
      set({ snapshot: e.snapshot() });
    };
    const offs = (
      ['timeupdate', 'play', 'pause', 'seeked', 'ratechange', 'loadedmetadata', 'ended'] as const
    ).map((ev) => e.on(ev, refresh));
    // Best effort only: these events may never fire if the OS kills the app.
    const onHide = () => {
      if (document.visibilityState === 'hidden') controller?.flush();
    };
    const onPageHide = () => controller?.flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      offs.forEach((off) => {
        off();
      });
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      sleepTimer?.stop();
      sleepTimer = null;
      controller?.dispose();
      engine = null;
      controller = null;
    };
  },

  async open(item) {
    if (!controller || !engine || !item.audioEdition) return;
    set({ error: null });
    try {
      await controller.open(item.audioEdition, {
        autoplay: true,
        defaultRate: useSettings.getState().settings.defaultPlaybackRate,
      });
      unbindMediaSession?.();
      const { skipBackSec, skipForwardSec } = useSettings.getState().settings;
      unbindMediaSession = bindMediaSession(engine, {
        ...(await mediaMetadataOf(item.work)),
        skipBackSec,
        skipForwardSec,
        // Only for multi-chapter books: on some platforms track buttons replace the ±seconds ones.
        ...(item.chapterCount > 1
          ? {
              onPreviousTrack: () => void get().previousChapter(),
              onNextTrack: () => void get().nextChapter(),
            }
          : {}),
      });
      set({ current: item, snapshot: engine.snapshot() });
    } catch (error) {
      set({ error: errorOf(error) });
    }
  },

  async close() {
    sleepTimer?.stop();
    await controller?.close();
    unbindMediaSession?.();
    unbindMediaSession = null;
    set({ current: null, snapshot: IDLE, expanded: false, chapters: [], chapterIndex: 0 });
  },

  toggle() {
    if (!engine || !get().current) return;
    if (engine.snapshot().playing) engine.pause();
    else void engine.play();
  },

  skip(direction) {
    if (!engine || !get().current) return;
    const { skipBackSec, skipForwardSec } = useSettings.getState().settings;
    engine.seek(engine.snapshot().positionSec + (direction < 0 ? -skipBackSec : skipForwardSec));
  },

  async previousChapter() {
    await guard(set, () => controller?.previous());
  },
  async nextChapter() {
    await guard(set, () => controller?.next());
  },
  async goToChapter(index) {
    await guard(set, () => controller?.goToChapter(index, { autoplay: true }));
  },

  setSleepTimer(choice) {
    if (!sleepTimer) return;
    if (choice === null) sleepTimer.stop();
    else if (choice === 'end-of-chapter') sleepTimer.startEndOfChapter();
    else sleepTimer.startMinutes(choice);
  },

  async jumpTo(item, fileId, positionSec) {
    if (get().current?.work.id !== item.work.id) await get().open(item);
    if (get().current?.work.id !== item.work.id) return; // open failed (error already shown)
    await guard(set, () => controller?.jumpTo(fileId, positionSec, { autoplay: true }));
  },

  position() {
    const item = get().current;
    const file = controller?.currentChapters[controller.currentChapterIndex];
    if (!item?.audioEdition || !engine || !file) return null;
    return {
      workId: item.work.id,
      editionId: item.audioEdition.id,
      fileId: file.id,
      positionSec: engine.snapshot().positionSec,
    };
  },

  seek: (positionSec) => engine?.seek(positionSec),
  setRate: (rate) => engine?.setPlaybackRate(rate),
  setExpanded: (expanded) => {
    set({ expanded });
  },
  dismissError: () => {
    set({ error: null });
  },
}));

async function guard(set: (p: Partial<PlayerState>) => void, action: () => Promise<void> | undefined) {
  try {
    await action();
  } catch (error) {
    set({ error: errorOf(error) });
  }
}
