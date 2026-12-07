import { create } from 'zustand';
import { container } from '../../app/container';
import { PlayerController } from '../../application/playerController';
import { DomainError } from '../../domain/errors';
import type { AudioEngine, AudioEngineSnapshot } from '../../domain/ports';
import type { LibraryItem } from '../../domain/types';
import { bindMediaSession } from '../../infrastructure/audio/mediaSession';
import { HtmlAudioEngine } from '../../infrastructure/audio/htmlAudioEngine';
import { useLibrary } from '../library/libraryStore';
import { useSettings } from '../settings/settingsStore';

const IDLE: AudioEngineSnapshot = { playing: false, positionSec: 0, durationSec: null, playbackRate: 1 };

interface PlayerState {
  current: LibraryItem | null;
  snapshot: AudioEngineSnapshot;
  error: DomainError['code'] | 'generic' | null;
  expanded: boolean;
  attach: (audio: HTMLAudioElement) => () => void;
  open: (item: LibraryItem) => Promise<void>;
  close: () => Promise<void>;
  toggle: () => void;
  skip: (direction: -1 | 1) => void;
  seek: (positionSec: number) => void;
  setRate: (rate: number) => void;
  setExpanded: (expanded: boolean) => void;
}

let engine: AudioEngine | null = null;
let controller: PlayerController | null = null;
let unbindMediaSession: (() => void) | null = null;

export const usePlayer = create<PlayerState>((set, get) => ({
  current: null,
  snapshot: IDLE,
  error: null,
  expanded: false,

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
      () => void useLibrary.getState().refresh(),
    );
    const refresh = () => set({ snapshot: e.snapshot() });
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
        title: item.work.title,
        artist: item.work.author,
        artworkUrl: `${import.meta.env.BASE_URL}icon-512.png`,
        skipBackSec,
        skipForwardSec,
      });
      set({ current: item, snapshot: engine.snapshot() });
    } catch (error) {
      if (!(error instanceof DomainError)) console.error(error);
      set({ error: error instanceof DomainError ? error.code : 'generic' });
    }
  },

  async close() {
    await controller?.close();
    unbindMediaSession?.();
    unbindMediaSession = null;
    set({ current: null, snapshot: IDLE, expanded: false });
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

  seek: (positionSec) => engine?.seek(positionSec),
  setRate: (rate) => engine?.setPlaybackRate(rate),
  setExpanded: (expanded) => set({ expanded }),
}));
