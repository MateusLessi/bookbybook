import { useCallback, useEffect, useRef, useState } from 'react';
import { ProgressTracker } from '../../application/progressTracker';
import { DomainError } from '../../domain/errors';
import type { AudioEngine, AudioEngineSnapshot } from '../../domain/ports';
import { resumePosition } from '../../domain/progress';
import type { Book } from '../../domain/types';
import { bindMediaSession } from '../../infrastructure/audio/mediaSession';
import { container } from '../../app/container';

export const SKIP_BACK_SEC = 15;
export const SKIP_FORWARD_SEC = 30;

const EMPTY: AudioEngineSnapshot = { playing: false, positionSec: 0, durationSec: null, playbackRate: 1 };

export function usePlayer(engine: AudioEngine | null, onProgressSaved: () => void) {
  const [book, setBook] = useState<Book | null>(null);
  const [snapshot, setSnapshot] = useState<AudioEngineSnapshot>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const trackerRef = useRef<ProgressTracker | null>(null);

  // Engine -> UI state + progress persistence.
  useEffect(() => {
    if (!engine) return;
    const refresh = () => setSnapshot(engine.snapshot());
    const save = (force: boolean) => {
      const tracker = trackerRef.current;
      if (!tracker) return;
      const s = engine.snapshot();
      // No metadata yet (loading/unloading): the position is meaningless.
      if (s.durationSec === null) return;
      const p = force
        ? tracker.flush(s.positionSec, s.durationSec, s.playbackRate)
        : tracker.tick(s.positionSec, s.durationSec, s.playbackRate);
      void p.then(onProgressSaved);
    };
    const offs = [
      engine.on('timeupdate', () => {
        refresh();
        save(false);
      }),
      ...(['play', 'loadedmetadata'] as const).map((e) => engine.on(e, refresh)),
      ...(['pause', 'seeked', 'ratechange', 'ended'] as const).map((e) =>
        engine.on(e, () => {
          refresh();
          save(true);
        }),
      ),
    ];
    // Best effort only: these events may never fire if the OS kills the app.
    const onHide = () => {
      if (document.visibilityState === 'hidden') save(true);
    };
    const onPageHide = () => save(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      offs.forEach((off) => off());
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [engine, onProgressSaved]);

  // Media Session (lock screen / headset controls) for the current book.
  useEffect(() => {
    if (!engine || !book) return;
    return bindMediaSession(engine, {
      title: book.title,
      artist: book.author,
      skipBackSec: SKIP_BACK_SEC,
      skipForwardSec: SKIP_FORWARD_SEC,
    });
  }, [engine, book]);

  /** Saves the current book's position, then detaches its tracker. */
  const detachCurrent = useCallback(async () => {
    const tracker = trackerRef.current;
    trackerRef.current = null;
    if (!engine || !tracker) return;
    const s = engine.snapshot();
    if (s.durationSec !== null) await tracker.flush(s.positionSec, s.durationSec, s.playbackRate);
    engine.pause();
  }, [engine]);

  const open = useCallback(
    async (target: Book, autoplay: boolean) => {
      if (!engine) return;
      setError(null);
      try {
        const files = await container.library.filesOf(target.id);
        const file = files[0];
        if (!file) throw new DomainError('file-missing', 'Este livro não possui arquivos.');
        const blob = await container.fileStoreFor(file.storage).get(file.id);
        if (!blob) {
          throw new DomainError(
            'file-missing',
            'O arquivo de áudio não está armazenado neste dispositivo. Importe-o novamente.',
          );
        }
        if (blob.size !== file.sizeBytes) {
          throw new DomainError('file-missing', 'O arquivo armazenado está incompleto ou corrompido. Importe-o novamente.');
        }
        await detachCurrent();
        const saved = await container.playback.get(target.id);
        const start = saved ? resumePosition(saved) : 0;
        await engine.load(blob, start, saved?.playbackRate ?? 1);
        // Attach the tracker only after the new source is ready, so events from
        // the previous/unloading source can never overwrite this book's progress.
        trackerRef.current = new ProgressTracker(container.playback, container.clock, target.id, file.id);
        const snap = engine.snapshot();
        if (snap.durationSec !== null && file.durationSec === null) {
          await container.library.updateFileDuration(file.id, snap.durationSec);
        }
        setBook(target);
        setSnapshot(snap);
        if (autoplay) await engine.play();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [engine, detachCurrent],
  );

  const close = useCallback(async () => {
    await detachCurrent();
    engine?.unload();
    setBook(null);
    setSnapshot(EMPTY);
    onProgressSaved();
  }, [engine, detachCurrent, onProgressSaved]);

  return { book, snapshot, error, open, close };
}
