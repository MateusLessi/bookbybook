import { clamp, clampPlaybackRate } from '../../domain/progress';
import type { AudioEngine, AudioEngineEvent, AudioEngineSnapshot } from '../../domain/ports';

/**
 * AudioEngine backed by a single, long-lived HTMLAudioElement.
 *
 * Why HTMLMediaElement and not Web Audio: it streams from a blob: URL (no full
 * decode into RAM), keeps playing in the background, integrates with the OS
 * media controls / Media Session, and supports preservesPitch. Web Audio's
 * decodeAudioData() would decode the whole book into PCM in memory.
 *
 * The element is reused (never recreated) because iOS ties the "user activated"
 * playback permission to the element that was started by a gesture.
 */
export class HtmlAudioEngine implements AudioEngine {
  private objectUrl: string | null = null;

  constructor(private readonly audio: HTMLAudioElement) {
    audio.preload = 'metadata';
    audio.preservesPitch = true;
  }

  async load(source: Blob, startAtSec: number, playbackRate: number): Promise<void> {
    this.unload();
    this.objectUrl = URL.createObjectURL(source);
    const ready = new Promise<void>((resolve, reject) => {
      const onMeta = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error(`Falha ao carregar áudio (código ${this.audio.error?.code ?? '?'})`));
      };
      const cleanup = () => {
        this.audio.removeEventListener('loadedmetadata', onMeta);
        this.audio.removeEventListener('error', onError);
      };
      this.audio.addEventListener('loadedmetadata', onMeta);
      this.audio.addEventListener('error', onError);
    });
    this.audio.src = this.objectUrl;
    this.audio.load();
    await ready;
    const duration = this.durationOrNull();
    this.audio.currentTime = duration === null ? Math.max(0, startAtSec) : clamp(startAtSec, 0, duration);
    this.setPlaybackRate(playbackRate);
  }

  unload(): void {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  play(): Promise<void> {
    return this.audio.play();
  }

  pause(): void {
    this.audio.pause();
  }

  seek(positionSec: number): void {
    const duration = this.durationOrNull();
    this.audio.currentTime = clamp(positionSec, 0, duration ?? Number.POSITIVE_INFINITY);
  }

  setVolume(volume: number): void {
    this.audio.volume = Math.min(1, Math.max(0, volume));
  }

  setPlaybackRate(rate: number): void {
    const safe = clampPlaybackRate(rate);
    this.audio.defaultPlaybackRate = safe;
    this.audio.playbackRate = safe;
  }

  snapshot(): AudioEngineSnapshot {
    return {
      playing: !this.audio.paused && !this.audio.ended,
      positionSec: this.audio.currentTime,
      durationSec: this.durationOrNull(),
      playbackRate: this.audio.playbackRate,
    };
  }

  on(event: AudioEngineEvent, listener: () => void): () => void {
    this.audio.addEventListener(event, listener);
    return () => this.audio.removeEventListener(event, listener);
  }

  private durationOrNull(): number | null {
    const d = this.audio.duration;
    return Number.isFinite(d) && d > 0 ? d : null;
  }
}
