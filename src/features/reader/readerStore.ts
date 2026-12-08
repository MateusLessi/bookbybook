import { create } from 'zustand';
import { container } from '../../app/container';
import { audioTargetForReading, loadChapterMap, readingTargetForAudio } from '../../application/chapterLinks';
import { ReadingTracker } from '../../application/reading';
import { DomainError, type DomainErrorCode } from '../../domain/errors';
import { chapterAtSection, locationFraction, type TextChapter } from '../../domain/reading';
import type { TextDocument, TextLocation, WorkId } from '../../domain/types';
import { useLibrary } from '../library/libraryStore';
import { usePlayer } from '../player/playerStore';

export type ReaderChapter = TextChapter & { depth: number };

/** A navigation request for the active view; `seq` makes repeated jumps to the same place distinct. */
export interface ReaderTarget extends TextLocation {
  fragment?: string;
  seq: number;
}

interface ReaderState {
  workId: WorkId | null;
  document: TextDocument | null;
  data: Uint8Array | null;
  loading: boolean;
  error: DomainErrorCode | 'generic' | null;
  chapters: ReaderChapter[];
  sectionCount: number;
  location: TextLocation;
  target: ReaderTarget | null;
  /** Opens a work's text: at a location, at the spot matching an audio position, or where the reader stopped. */
  open: (workId: WorkId, at?: OpenAt) => Promise<void>;
  /** Plays the audiobook from the chapter (or book fraction) being read. */
  listenHere: () => Promise<'ok' | 'no-audio'>;
  /** Set when the last switch between reading and listening used an approximate position. */
  approximate: boolean;
  /** Called by the view once it parsed the document. */
  setStructure: (chapters: ReaderChapter[], sectionCount: number) => void;
  /** Called by the view while the user reads. */
  report: (location: TextLocation) => void;
  goTo: (location: TextLocation & { fragment?: string }) => void;
  goToChapter: (index: number) => void;
  close: () => Promise<void>;
}

export type OpenAt = (TextLocation & { fragment?: string }) | { audioChapter: number; bookFraction: number };

let tracker: ReadingTracker | null = null;
let seq = 0;
/** Audio position to translate once the document structure is known. */
let fromAudio: { audioChapter: number; bookFraction: number } | null = null;

export const useReader = create<ReaderState>((set, get) => ({
  workId: null,
  document: null,
  data: null,
  loading: false,
  error: null,
  chapters: [],
  sectionCount: 0,
  location: { section: 0, offset: 0 },
  target: null,
  approximate: false,

  async open(workId, at) {
    const audio = at && 'audioChapter' in at ? at : null;
    const location = at && !('audioChapter' in at) ? at : undefined;
    if (get().workId === workId && (get().data || get().loading)) {
      // Already open (or opening): just move.
      if (location) get().goTo(location);
      if (audio) await translateAudio(audio);
      return;
    }
    fromAudio = audio;
    await get().close();
    set({ workId, loading: true, error: null, data: null, document: null, chapters: [], sectionCount: 0 });
    try {
      const editions = await container.library.editionsOf(workId);
      const edition = editions.find((e) => e.kind === 'text');
      const document = edition ? await container.texts.documentOf(edition.id) : undefined;
      if (!edition || !document) throw new DomainError('file-missing', 'Sem texto.');
      const blob = await container.fileStoreFor(document.storage).get(document.id);
      if (!blob || blob.size !== document.sizeBytes) {
        throw new DomainError('file-missing', 'Arquivo ausente.', document.originalName);
      }
      const saved = await container.texts.getReading(edition.id);
      const start = location ?? saved?.location ?? { section: 0, offset: 0 };
      const data = new Uint8Array(await blob.arrayBuffer());
      if (get().workId !== workId) return; // user left meanwhile
      set({ document, data, loading: false, location: start, target: { ...start, seq: ++seq } });
    } catch (error) {
      if (!(error instanceof DomainError)) console.error(error);
      set({ loading: false, error: error instanceof DomainError ? error.code : 'generic' });
    }
  },

  setStructure(chapters, sectionCount) {
    const { document } = get();
    if (!document) return;
    set({ chapters, sectionCount });
    tracker = new ReadingTracker(container.texts, container.clock, document.editionId, sectionCount);
    if (fromAudio) {
      const audio = fromAudio;
      fromAudio = null;
      void translateAudio(audio);
    }
  },

  async listenHere() {
    const { workId, chapters, location, sectionCount } = get();
    const item = useLibrary.getState().items.find((i) => i.work.id === workId);
    if (!workId || !item?.audioEdition) return 'no-audio';
    const map = await loadChapterMap(workId, chapters, container);
    const at =
      map && audioTargetForReading(map, chapters, location, locationFraction(location, sectionCount));
    if (!at) return 'no-audio';
    set({ approximate: at.approximate });
    await usePlayer.getState().jumpTo(item, at.file.id, at.positionSec);
    return 'ok';
  },

  report(location) {
    set({ location });
    tracker?.update(location);
  },

  goTo(location) {
    set({ target: { ...location, seq: ++seq } });
  },

  goToChapter(index) {
    const chapter = get().chapters[index];
    if (chapter)
      get().goTo({
        section: chapter.section,
        offset: 0,
        ...(chapter.fragment ? { fragment: chapter.fragment } : {}),
      });
  },

  async close() {
    await tracker?.flush();
    tracker = null;
    set({
      workId: null,
      document: null,
      data: null,
      target: null,
      chapters: [],
      sectionCount: 0,
      error: null,
    });
    void useLibrary.getState().refresh();
  },
}));

async function translateAudio(audio: { audioChapter: number; bookFraction: number }): Promise<void> {
  const { workId, chapters, sectionCount } = useReader.getState();
  if (!workId || sectionCount === 0) {
    fromAudio = audio;
    return;
  }
  const map = await loadChapterMap(workId, chapters, container);
  const target =
    map && readingTargetForAudio(map, chapters, sectionCount, audio.audioChapter, audio.bookFraction);
  if (!target) return;
  const { approximate, ...location } = target;
  useReader.setState({ approximate });
  useReader.getState().goTo(location);
}

/** Saves the position when the app goes to the background (best effort). */
export function flushReading(): void {
  void tracker?.flush();
}

export function currentChapterIndex(state: Pick<ReaderState, 'chapters' | 'location'>): number {
  return chapterAtSection(state.chapters, state.location.section);
}

export function readingFraction(state: Pick<ReaderState, 'location' | 'sectionCount'>): number {
  return locationFraction(state.location, state.sectionCount);
}
