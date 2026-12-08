import { isLastChapter } from '../domain/chapters';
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
import type { AudioFile, Edition, StorageBackend } from '../domain/types';
import { ProgressTracker } from './progressTracker';

export interface PlayerDeps {
  engine: AudioEngine;
  library: LibraryRepository;
  playback: PlaybackRepository;
  fileStoreFor: (backend: StorageBackend) => FileStore;
  clock: Clock;
}

export interface PlayerEvents {
  /** Progress was written to storage. */
  onProgressSaved?: () => void;
  /** The current chapter changed (open, next/previous, auto-advance). */
  onChapterChange?: (index: number, chapters: readonly AudioFile[]) => void;
  /** Auto-advance failed (e.g. next chapter missing on this device). */
  onError?: (error: unknown) => void;
  /** The sleep timer stopped playback at the end of a chapter. */
  onStoppedAtChapterEnd?: () => void;
}

/** Restart the current chapter instead of going back when past this point. */
export const PREVIOUS_RESTARTS_AFTER_SEC = 3;

/**
 * Application service that owns "what is playing" and progress persistence.
 * Each file of an audio edition is a chapter; at the end of a chapter playback
 * continues with the next one. UI-agnostic: React subscribes to callbacks.
 */
export class PlayerController {
  private tracker: ProgressTracker | null = null;
  private edition: Edition | null = null;
  private chapters: AudioFile[] = [];
  private chapterIndex = 0;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly deps: PlayerDeps,
    private readonly events: PlayerEvents = {},
  ) {
    const { engine } = deps;
    this.offs.push(
      engine.on('timeupdate', () => {
        this.save(false);
      }),
      ...(['pause', 'seeked', 'ratechange'] as const).map((e) =>
        engine.on(e, () => {
          this.save(true);
        }),
      ),
      engine.on('ended', () => {
        void this.onEnded();
      }),
    );
  }

  get currentEdition(): Edition | null {
    return this.edition;
  }

  get currentChapterIndex(): number {
    return this.chapterIndex;
  }

  get currentChapters(): readonly AudioFile[] {
    return this.chapters;
  }

  snapshot(): AudioEngineSnapshot {
    return this.deps.engine.snapshot();
  }

  /** Opens an edition at its saved chapter and position. Throws DomainError on missing/corrupt files. */
  async open(edition: Edition, options: { autoplay: boolean; defaultRate: number }): Promise<void> {
    const chapters = await this.deps.library.filesOf(edition.id);
    if (chapters.length === 0) throw new DomainError('file-missing', 'Este livro não possui arquivos.');
    const saved = await this.deps.playback.get(edition.id);
    const savedIndex = saved ? chapters.findIndex((c) => c.id === saved.fileId) : -1;
    const index = savedIndex >= 0 && !saved?.completed ? savedIndex : 0;
    const start = saved && savedIndex >= 0 ? resumePosition(saved) : 0;

    await this.detach();
    this.edition = edition;
    this.chapters = chapters;
    await this.loadChapter(index, start, saved?.playbackRate ?? options.defaultRate, options.autoplay);
  }

  async goToChapter(index: number, options: { autoplay?: boolean } = {}): Promise<void> {
    if (!this.edition || index < 0 || index >= this.chapters.length) return;
    const s = this.deps.engine.snapshot();
    await this.detach();
    await this.loadChapter(index, 0, s.playbackRate, options.autoplay ?? s.playing);
  }

  /** Jumps to a position inside a chapter (e.g. from a bookmark). Unknown file ids are ignored. */
  async jumpTo(fileId: string, positionSec: number, options: { autoplay?: boolean } = {}): Promise<void> {
    const index = this.chapters.findIndex((c) => c.id === fileId);
    if (!this.edition || index < 0) return;
    const s = this.deps.engine.snapshot();
    if (index === this.chapterIndex) {
      this.deps.engine.seek(positionSec);
      if (options.autoplay && !s.playing) await this.deps.engine.play();
      return;
    }
    await this.detach();
    await this.loadChapter(index, positionSec, s.playbackRate, options.autoplay ?? s.playing);
  }

  /** Like a CD player: restart the chapter, or go to the previous one near its start. */
  async previous(): Promise<void> {
    if (this.deps.engine.snapshot().positionSec > PREVIOUS_RESTARTS_AFTER_SEC || this.chapterIndex === 0) {
      this.deps.engine.seek(0);
      return;
    }
    await this.goToChapter(this.chapterIndex - 1);
  }

  async next(): Promise<void> {
    await this.goToChapter(this.chapterIndex + 1);
  }

  async close(): Promise<void> {
    await this.detach();
    this.deps.engine.unload();
    this.edition = null;
    this.chapters = [];
    this.chapterIndex = 0;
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

  private async loadChapter(index: number, startSec: number, rate: number, autoplay: boolean): Promise<void> {
    const { engine, library, playback, clock } = this.deps;
    const file = this.chapters[index];
    if (!this.edition || !file) return;
    const blob = await this.deps.fileStoreFor(file.storage).get(file.id);
    if (!blob) throw new DomainError('file-missing', 'Arquivo ausente neste dispositivo.', file.originalName);
    if (blob.size !== file.sizeBytes) {
      throw new DomainError('file-missing', 'Arquivo incompleto ou corrompido.', file.originalName);
    }
    await engine.load(blob, startSec, rate);
    // Attach the tracker only after the new source is ready, so events from the
    // previous source can never overwrite this chapter's progress.
    this.tracker = new ProgressTracker(playback, clock, this.edition.id, file.id);
    this.chapterIndex = index;
    const duration = engine.snapshot().durationSec;
    if (duration !== null && file.durationSec !== duration) {
      file.durationSec = duration;
      await library.updateFileDuration(file.id, duration);
    }
    this.events.onChapterChange?.(index, this.chapters);
    if (autoplay) await engine.play();
    else this.save(true);
  }

  /** Sleep timer "end of chapter": the next `ended` loads the next chapter paused instead of playing it. */
  stopAtChapterEnd = false;

  private async onEnded(): Promise<void> {
    const stop = this.stopAtChapterEnd;
    this.stopAtChapterEnd = false;
    if (stop) this.events.onStoppedAtChapterEnd?.();
    if (isLastChapter(this.chapters, this.chapterIndex)) {
      this.save(true); // records completion
      return;
    }
    try {
      // Paused at the start of the next chapter, so resuming continues the book.
      await this.goToChapter(this.chapterIndex + 1, { autoplay: !stop });
    } catch (error) {
      this.events.onError?.(error);
    }
  }

  private async detach(): Promise<void> {
    const tracker = this.tracker;
    this.tracker = null;
    if (!tracker) return;
    const s = this.deps.engine.snapshot();
    const last = isLastChapter(this.chapters, this.chapterIndex);
    if (s.durationSec !== null) await tracker.flush(s.positionSec, s.durationSec, s.playbackRate, last);
    this.deps.engine.pause();
    this.events.onProgressSaved?.();
  }

  private save(force: boolean): void {
    const tracker = this.tracker;
    if (!tracker) return;
    const s = this.deps.engine.snapshot();
    // No metadata yet (loading/unloading): the position is meaningless.
    if (s.durationSec === null) return;
    // Only the last chapter can mark the whole book as completed.
    const last = isLastChapter(this.chapters, this.chapterIndex);
    const done = force
      ? tracker.flush(s.positionSec, s.durationSec, s.playbackRate, last)
      : tracker.tick(s.positionSec, s.durationSec, s.playbackRate, last);
    void done.then(() => this.events.onProgressSaved?.());
  }
}
