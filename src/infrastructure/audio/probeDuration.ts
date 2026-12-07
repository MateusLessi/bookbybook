/**
 * Reads an audio file's duration from its metadata with a throwaway
 * HTMLAudioElement (preload="metadata": only headers are read, not the whole file).
 * Best effort: returns null on unsupported files or after a timeout.
 */
export function probeDuration(file: Blob, timeoutMs = 10_000): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      clearTimeout(timer);
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => {
      done(null);
    }, timeoutMs);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      done(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null);
    };
    audio.onerror = () => {
      done(null);
    };
    audio.src = url;
  });
}
