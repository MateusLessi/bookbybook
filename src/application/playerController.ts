import { DomainError } from '../domain/errors';
import type {
  AudioEngine,
  AudioEngineSnapshot,
  Clock,
  FileStore,
  LibraryRepository,
  PlaybackRepository,
} from '../domain/ports';
import { resumePosition } from '../domain/progress';
import type { Edition, StorageBackend } from '../domain/types';
import { ProgressTracker } from './progressTracker';

export interface PlayerDeps {
  engine: AudioEngine;
  library: LibraryRepository;
  playback: PlaybackRepository;
  fileStoreFor: (backend: StorageBackend) => FileStore;
  clock: Clock;
}

/**
 * Application service that owns "what is playing" and progress persistence.
 * UI-agnostic: React (or a future native shell) subscribes to snapshots.
 */
export class PlayerController {
  private tracker: ProgressTracker | null = null;
  private edition: Edition | null = null;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly deps: PlayerDeps,
    private readonly onProgressSaved: () => void = () => undefined,
  ) {
    const { engine } = deps;
    this.offs.push(
      engine.on('timeupdate', () => this.save(false)),
      ...(['pause', 'seeked', 'ratechange', 'ended'] as const).map((e) =>
        engine.on(e, () => this.save(true)),
      ),
    );
  }

  get currentEdition(): Edition | null {
    return this.edition;
  }

  snapshot(): AudioEngineSnapshot {
    return this.deps.engine.snapshot();
  }

  /** Loads the edition's first file at the saved position. Throws DomainError on missing/corrupt files. */
  async open(edition: Edition, options: { autoplay: boolean; defaultRate: number }): Promise<void> {
    const { engine, library, playback } = this.deps;
    const files = await library.filesOf(edition.id);
    const file = files[0];
    if (!file) throw new DomainError('file-missing', 'Este livro não possui arquivos.');
    const blob = await this.deps.fileStoreFor(file.storage).get(file.id);
    if (!blob)
      throw new DomainError('file-missing', 'O arquivo de áudio não está armazenado neste dispositivo.');
    if (blob.size !== file.sizeBytes) {
      throw new DomainError('file-missing', 'O arquivo armazenado está incompleto ou corrompido.');
    }

    await this.detach();
    const saved = await playback.get(edition.id);
    await engine.load(blob, saved ? resumePosition(saved) : 0, saved?.playbackRate ?? options.defaultRate);
    // Attach the tracker only after the new source is ready, so events from the
    // previous source can never overwrite this edition's progress.
    this.tracker = new ProgressTracker(playback, this.deps.clock, edition.id, file.id);
    this.edition = edition;
    const duration = engine.snapshot().durationSec;
    if (duration !== null && file.durationSec === null) await library.updateFileDuration(file.id, duration);
    if (options.autoplay) await engine.play();
  }

  async close(): Promise<void> {
    await this.detach();
    this.deps.engine.unload();
    this.edition = null;
  }

  /** Best effort, for pagehide/visibilitychange. The periodic save is the real guarantee. */
  flush(): void {
    this.save(true);
  }

  dispose(): void {
    this.offs.forEach((off) => {
      off();
    });
  }

  private async detach(): Promise<void> {
    const tracker = this.tracker;
    this.tracker = null;
    if (!tracker) return;
    const s = this.deps.engine.snapshot();
    if (s.durationSec !== null) await tracker.flush(s.positionSec, s.durationSec, s.playbackRate);
    this.deps.engine.pause();
    this.onProgressSaved();
  }

  private save(force: boolean): void {
    const tracker = this.tracker;
    if (!tracker) return;
    const s = this.deps.engine.snapshot();
    // No metadata yet (loading/unloading): the position is meaningless.
    if (s.durationSec === null) return;
    const done = force
      ? tracker.flush(s.positionSec, s.durationSec, s.playbackRate)
      : tracker.tick(s.positionSec, s.durationSec, s.playbackRate);
    void done.then(this.onProgressSaved);
  }
}
