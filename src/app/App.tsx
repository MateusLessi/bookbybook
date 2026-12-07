import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { importAudioFile } from '../application/importAudio';
import { DomainError } from '../domain/errors';
import { formatClock, MAX_PLAYBACK_RATE, MIN_PLAYBACK_RATE, progressFraction } from '../domain/progress';
import type { AudioEngine } from '../domain/ports';
import type { Book, PlaybackState } from '../domain/types';
import { HtmlAudioEngine } from '../infrastructure/audio/htmlAudioEngine';
import { formatBytes, readStorageStatus, requestPersistentStorage, type StorageStatus } from '../infrastructure/storage/storageStatus';
import { SKIP_BACK_SEC, SKIP_FORWARD_SEC, usePlayer } from '../features/player/usePlayer';
import { container } from './container';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].filter((r) => r >= MIN_PLAYBACK_RATE && r <= MAX_PLAYBACK_RATE);

interface LibraryEntry {
  book: Book;
  progress: PlaybackState | undefined;
}

export function App() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const online = useOnlineStatus();

  useEffect(() => {
    if (audioRef.current) setEngine(new HtmlAudioEngine(audioRef.current));
  }, []);

  const refreshLibrary = useCallback(async () => {
    const books = await container.library.listBooks();
    const withProgress = await Promise.all(
      books.map(async (book) => ({ book, progress: await container.playback.get(book.id) })),
    );
    setEntries(withProgress);
    setStorage(await readStorageStatus());
  }, []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const player = usePlayer(engine, refreshLibrary);

  const importFiles = async (files: FileList | File[]) => {
    setBusy(true);
    setMessage(null);
    const errors: string[] = [];
    for (const file of Array.from(files)) {
      try {
        await importAudioFile(file, {
          files: container.fileStore,
          library: container.library,
          clock: container.clock,
          newId: container.newId,
          fingerprint: container.fingerprint,
        });
      } catch (e) {
        errors.push(e instanceof DomainError ? e.message : `Falha ao importar ${file.name}.`);
        if (!(e instanceof DomainError)) console.error(e);
      }
    }
    // Ask for persistent storage right after the user stored something valuable.
    await requestPersistentStorage();
    await refreshLibrary();
    setBusy(false);
    setMessage(errors.length ? errors.join(' ') : 'Importação concluída.');
  };

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void importFiles(e.target.files);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files.length) void importFiles(e.dataTransfer.files);
  };

  const remove = async (book: Book) => {
    if (!window.confirm(`Excluir “${book.title}” deste dispositivo? O progresso também será apagado.`)) return;
    if (player.book?.id === book.id) await player.close();
    const files = await container.library.filesOf(book.id);
    await Promise.all(files.map((f) => container.fileStoreFor(f.storage).remove(f.id)));
    await container.library.deleteBook(book.id);
    await refreshLibrary();
  };

  const s = player.snapshot;
  const duration = s.durationSec ?? 0;

  return (
    <div className="app" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <header className="topbar">
        <h1 className="brand">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={32} height={32} />
          BookByBook
        </h1>
        <span className={`pill ${online ? 'pill--ok' : 'pill--off'}`} data-testid="network">
          {online ? 'Online' : 'Offline'}
        </span>
      </header>

      <main className="content">
        <section aria-labelledby="library-title">
          <div className="section-head">
            <h2 id="library-title">Biblioteca</h2>
            <label className="button button--primary">
              {busy ? 'Importando…' : 'Importar áudio'}
              <input
                type="file"
                accept=".mp3,.m4a,.m4b,audio/mpeg,audio/mp4,audio/x-m4a,audio/x-m4b"
                multiple
                disabled={busy}
                onChange={onInput}
                className="visually-hidden"
                data-testid="import-input"
              />
            </label>
          </div>
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          {player.error && (
            <p className="notice notice--error" role="alert">
              {player.error}
            </p>
          )}

          {entries.length === 0 ? (
            <div className="empty">
              <p>Sua biblioteca está vazia.</p>
              <p className="muted">Importe um arquivo MP3 (ou arraste-o para esta janela no computador).</p>
            </div>
          ) : (
            <ul className="library" data-testid="library">
              {entries.map(({ book, progress }) => {
                const pct = Math.round(progressFraction(progress?.positionSec ?? 0, progress?.durationSec ?? null) * 100);
                return (
                  <li key={book.id} className="book">
                    <div className="cover" aria-hidden="true">
                      {book.title.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="book__body">
                      <p className="book__title">{book.title}</p>
                      <p className="muted">{book.author ?? 'Autor desconhecido'}</p>
                      <div className="bar" aria-hidden="true">
                        <span style={{ width: `${pct}%` }} />
                      </div>
                      <p className="muted small" data-testid="book-progress">
                        {progress?.completed
                          ? 'Concluído'
                          : progress
                            ? `${pct}% · parou em ${formatClock(progress.positionSec)}`
                            : 'Não iniciado'}
                      </p>
                    </div>
                    <div className="book__actions">
                      <button className="button" onClick={() => void player.open(book, true)}>
                        {progress && !progress.completed ? 'Continuar' : 'Ouvir'}
                      </button>
                      <button className="button button--ghost" onClick={() => void remove(book)} aria-label={`Excluir ${book.title}`}>
                        Excluir
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="storage-title" className="storage">
          <h2 id="storage-title">Armazenamento neste dispositivo</h2>
          <dl>
            <dt>Backend</dt>
            <dd data-testid="storage-backend">{container.fileStore.backend === 'opfs' ? 'OPFS' : 'IndexedDB (fallback)'}</dd>
            <dt>Persistente</dt>
            <dd data-testid="storage-persisted">
              {storage?.persisted === true ? 'Sim' : storage?.persisted === false ? 'Não garantido' : 'Desconhecido'}
            </dd>
            <dt>Uso / cota</dt>
            <dd>
              {formatBytes(storage?.usageBytes ?? null)} / {formatBytes(storage?.quotaBytes ?? null)}
            </dd>
          </dl>
          {storage?.persisted === false && (
            <p className="muted small">
              O navegador pode apagar os arquivos se faltar espaço. No iPhone, instale o app na Tela de Início para
              reduzir esse risco.
            </p>
          )}
        </section>
      </main>

      <footer className={`player ${player.book ? '' : 'player--hidden'}`} aria-label="Player">
        <audio ref={audioRef} data-testid="audio" />
        {player.book && (
          <>
            <div className="player__info">
              <p className="book__title" data-testid="now-playing">
                {player.book.title}
              </p>
              <p className="muted small">
                <span data-testid="elapsed">{formatClock(s.positionSec)}</span> · −{formatClock(duration - s.positionSec)} ·{' '}
                {formatClock(duration)}
              </p>
            </div>
            <input
              type="range"
              className="seek"
              min={0}
              max={duration || 0}
              step={1}
              value={Math.min(s.positionSec, duration)}
              onChange={(e) => engine?.seek(Number(e.target.value))}
              aria-label="Posição"
              aria-valuetext={`${formatClock(s.positionSec)} de ${formatClock(duration)}`}
            />
            <div className="player__controls">
              <button className="button button--ghost" onClick={() => engine?.seek(s.positionSec - SKIP_BACK_SEC)}>
                −{SKIP_BACK_SEC}s
              </button>
              <button
                className="button button--primary button--round"
                onClick={() => (s.playing ? engine?.pause() : void engine?.play())}
                aria-label={s.playing ? 'Pausar' : 'Reproduzir'}
                data-testid="play-toggle"
              >
                {s.playing ? '❚❚' : '▶'}
              </button>
              <button className="button button--ghost" onClick={() => engine?.seek(s.positionSec + SKIP_FORWARD_SEC)}>
                +{SKIP_FORWARD_SEC}s
              </button>
              <select
                aria-label="Velocidade"
                value={RATES.includes(s.playbackRate) ? s.playbackRate : 1}
                onChange={(e) => engine?.setPlaybackRate(Number(e.target.value))}
              >
                {RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </footer>
    </div>
  );
}

function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
