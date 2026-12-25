import { create } from 'zustand';
import { container } from '../../app/container';
import { PROGRESS_CONFLICT_SEC } from '../../domain/sync';
import type { LibraryItem } from '../../domain/types';
import { useLibrary } from '../library/libraryStore';
import { usePlayer } from '../player/playerStore';
import { useReader } from '../reader/readerStore';

export type SyncStatus = 'unavailable' | 'signed-out' | 'idle' | 'syncing' | 'offline' | 'error';

/** Another device stopped somewhere else in the book open in the player. */
export interface PositionOffer {
  item: LibraryItem;
  fileId: string;
  positionSec: number;
}

interface SyncState {
  status: SyncStatus;
  email: string | null;
  lastSyncAt: number | null;
  offer: PositionOffer | null;
  start: () => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  acceptOffer: () => Promise<void>;
  dismissOffer: () => void;
}

const INTERVAL_MS = 2 * 60_000;
let started = false;

export const useSync = create<SyncState>((set, get) => ({
  status: container.remote ? 'signed-out' : 'unavailable',
  email: null,
  lastSyncAt: null,
  offer: null,

  /** Called once at startup. Does nothing (and loads no network code) unless sync is configured. */
  async start() {
    const remote = container.remote;
    if (!remote || started) return;
    started = true;
    installHooks(set);
    // Imported a book that other devices already know: apply what was waiting for it.
    useLibrary.subscribe((s, prev) => {
      if (s.lastImport && s.lastImport !== prev.lastImport && s.lastImport.imported > 0) {
        void container.sync.applyPending().then(async (n) => {
          if (n > 0) await useLibrary.getState().refresh();
        });
      }
    });
    const syncIfSignedIn = () => {
      if (get().email) void get().syncNow();
    };
    document.addEventListener('visibilitychange', syncIfSignedIn); // hidden: push before switching devices
    window.addEventListener('online', syncIfSignedIn);
    setInterval(() => {
      if (document.visibilityState === 'visible') syncIfSignedIn();
    }, INTERVAL_MS);
    try {
      const email = await remote.currentEmail();
      set({ email, status: email ? 'idle' : 'signed-out' });
      syncIfSignedIn();
    } catch {
      set({ status: 'error' });
    }
  },

  async signUp(email, password) {
    const remote = container.remote;
    if (!remote) return { needsConfirmation: false };
    const result = await remote.signUp(email.trim(), password);
    if (!result.needsConfirmation) await afterSignIn();
    return result;
  },

  async signIn(email, password) {
    await container.remote?.signIn(email.trim(), password);
    await afterSignIn();
  },

  async signOut() {
    await container.remote?.signOut();
    await container.syncStore.reset();
    set({ email: null, status: 'signed-out', lastSyncAt: null, offer: null });
  },

  async syncNow() {
    const remote = container.remote;
    if (!remote || !get().email) return;
    if (!isOnline()) {
      set({ status: 'offline' });
      return;
    }
    set({ status: 'syncing' });
    try {
      const report = await container.sync.sync(remote);
      set({ status: 'idle', lastSyncAt: Date.now() });
      if (report.applied > 0) await useLibrary.getState().refresh();
    } catch (error) {
      console.warn('sync failed', error);
      set({ status: isOnline() ? 'error' : 'offline' });
    }
  },

  async acceptOffer() {
    const offer = get().offer;
    set({ offer: null });
    if (offer) await usePlayer.getState().jumpTo(offer.item, offer.fileId, offer.positionSec);
  },

  dismissOffer() {
    set({ offer: null });
  },
}));

/** Start from a clean slate for this account, then offer what this device already has. */
async function afterSignIn(): Promise<void> {
  const remote = container.remote;
  if (!remote) return;
  await container.syncStore.reset();
  await container.sync.markExisting(await container.syncBridge.existing());
  useSync.setState({ email: await remote.currentEmail(), status: 'idle' });
  await useSync.getState().syncNow();
}

/**
 * Remote progress for the book that is open right now is not written over the
 * position in use: the player would save its own position a moment later anyway.
 * When it differs by more than PROGRESS_CONFLICT_SEC, the user is asked.
 */
function installHooks(set: (s: Partial<SyncState>) => void): void {
  container.syncHooks.beforePlaybackApply = (editionId, remote) => {
    const player = usePlayer.getState();
    const here = player.position();
    if (!here || here.editionId !== editionId || !player.current) return true;
    if (
      here.fileId !== remote.fileId ||
      Math.abs(here.positionSec - remote.positionSec) > PROGRESS_CONFLICT_SEC
    ) {
      set({ offer: { item: player.current, fileId: remote.fileId, positionSec: remote.positionSec } });
    }
    return false;
  };
  container.syncHooks.beforeReadingApply = (editionId) =>
    useReader.getState().document?.editionId !== editionId;
}

/** A function, so the value is read again after awaits (it changes while a sync runs). */
function isOnline(): boolean {
  return navigator.onLine;
}
