import {
  applyOverrides,
  audioChapterForText,
  autoMapChapters,
  chapterAtSection,
  locationAtFraction,
  type TextChapter,
} from '../domain/reading';
import type { Clock, LibraryRepository, TextRepository } from '../domain/ports';
import type { AudioFile, TextLocation, WorkId } from '../domain/types';

export interface LinkDeps {
  library: LibraryRepository;
  texts: TextRepository;
  clock: Clock;
}

export interface ChapterMap {
  audioFiles: AudioFile[];
  /** audio chapter index → text chapter index (overrides applied). */
  mapping: number[];
  /** Automatic mapping, to show which entries the user changed. */
  auto: number[];
  overrides: Record<number, number>;
}

export const chapterName = (file: Pick<AudioFile, 'originalName'>) =>
  file.originalName.replace(/\.[^.]+$/, '');

export async function loadChapterMap(
  workId: WorkId,
  textChapters: readonly TextChapter[],
  deps: LinkDeps,
): Promise<ChapterMap | null> {
  const editions = await deps.library.editionsOf(workId);
  const audio = editions.find((e) => e.kind === 'audio');
  if (!audio) return null;
  const audioFiles = await deps.library.filesOf(audio.id);
  const auto = autoMapChapters(
    audioFiles.map(chapterName),
    textChapters.map((c) => c.title),
  );
  const overrides = (await deps.texts.getLinks(workId))?.overrides ?? {};
  // Ignore stale overrides (text file replaced by one with fewer chapters).
  const valid = Object.fromEntries(
    Object.entries(overrides).filter(([a, t]) => Number(a) < audioFiles.length && t < textChapters.length),
  );
  return { audioFiles, auto, overrides: valid, mapping: applyOverrides(auto, valid) };
}

export async function saveOverride(
  workId: WorkId,
  map: ChapterMap,
  audioChapter: number,
  textChapter: number,
  deps: LinkDeps,
): Promise<ChapterMap> {
  const overrides: Record<number, number> = Object.fromEntries(
    Object.entries({ ...map.overrides, [audioChapter]: textChapter }).filter(
      ([a, t]) => map.auto[Number(a)] !== t,
    ),
  );
  await deps.texts.saveLinks({ workId, overrides, updatedAt: deps.clock.now() });
  return { ...map, overrides, mapping: applyOverrides(map.auto, overrides) };
}

/**
 * Where to start listening for a reading position. With one audio file for
 * the whole book there are no chapters to match: use the same fraction of
 * the book (approximate).
 */
export function audioTargetForReading(
  map: ChapterMap,
  textChapters: readonly TextChapter[],
  location: TextLocation,
  readingFraction: number,
): { file: AudioFile; positionSec: number; approximate: boolean } | null {
  if (map.audioFiles.length === 1) {
    const file = map.audioFiles[0];
    if (!file) return null;
    return { file, positionSec: Math.max(0, readingFraction * (file.durationSec ?? 0)), approximate: true };
  }
  const textChapter = chapterAtSection(textChapters, location.section);
  const file = map.audioFiles[audioChapterForText(map.mapping, textChapter)];
  return file ? { file, positionSec: 0, approximate: false } : null;
}

/** Where to start reading for a listening position (audio chapter, or book fraction for single-file audio). */
export function readingTargetForAudio(
  map: ChapterMap,
  textChapters: readonly TextChapter[],
  sectionCount: number,
  audioChapter: number,
  bookFraction: number,
): (TextLocation & { fragment?: string; approximate: boolean }) | null {
  if (map.audioFiles.length === 1 || textChapters.length === 0) {
    return { ...locationAtFraction(bookFraction, sectionCount), approximate: true };
  }
  const chapter = textChapters[map.mapping[audioChapter] ?? 0];
  if (!chapter) return null;
  return {
    section: chapter.section,
    offset: 0,
    ...(chapter.fragment ? { fragment: chapter.fragment } : {}),
    approximate: false,
  };
}
