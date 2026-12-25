/**
 * What syncs between devices (ADR 0004). Audio and text files never leave the
 * device; books are matched across devices by file content fingerprints.
 *
 * Each record is the latest state of one thing, versioned by an HLC string:
 * the higher HLC wins (last-writer-wins per record). Deletions are kept as
 * tombstones so they also propagate.
 */
export type SyncKind = 'work' | 'playback' | 'reading' | 'bookmark';

const KINDS: readonly string[] = ['work', 'playback', 'reading', 'bookmark'];
export function isSyncKind(value: unknown): value is SyncKind {
  return typeof value === 'string' && KINDS.includes(value);
}

export interface SyncRecord {
  kind: SyncKind;
  /** Stable across devices: a file fingerprint, or a bookmark UUID. */
  key: string;
  hlc: string;
  deleted: boolean;
  /** JSON payload, validated on arrival (it comes from the network). */
  data: unknown;
}

export interface WorkData {
  title: string;
  author: string | null;
  description: string | null;
}

export interface PlaybackData {
  /** Fingerprint of the chapter file. */
  file: string;
  positionSec: number;
  playbackRate: number;
  completed: boolean;
}

export interface ReadingData {
  section: number;
  offset: number;
  fraction: number;
}

export interface BookmarkData {
  /** Work sync key (fingerprint of its first audio file). */
  work: string;
  file: string;
  positionSec: number;
  title: string;
  note: string;
  createdAt: number;
}

export const recordId = (r: Pick<SyncRecord, 'kind' | 'key'>) => `${r.kind}:${r.key}`;

/** True when `incoming` should replace `current`. Equal HLCs mean the same write. */
export function wins(
  incoming: Pick<SyncRecord, 'hlc'>,
  current: Pick<SyncRecord, 'hlc'> | undefined,
): boolean {
  return !current || incoming.hlc > current.hlc;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);
const num = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

/** Validates payloads from the server: wrong shapes are dropped, never trusted. */
export function parseWork(d: unknown): WorkData | null {
  if (!isObj(d)) return null;
  const title = str(d.title, 300);
  if (!title) return null;
  return { title, author: str(d.author, 300), description: str(d.description, 10_000) };
}

export function parsePlayback(d: unknown): PlaybackData | null {
  if (!isObj(d)) return null;
  const file = str(d.file, 200);
  const positionSec = num(d.positionSec, 0, 1e7);
  const playbackRate = num(d.playbackRate, 0.25, 4);
  if (!file || positionSec === null || playbackRate === null || typeof d.completed !== 'boolean') return null;
  return { file, positionSec, playbackRate, completed: d.completed };
}

export function parseReading(d: unknown): ReadingData | null {
  if (!isObj(d)) return null;
  const section = num(d.section, 0, 1e6);
  const offset = num(d.offset, 0, 1);
  const fraction = num(d.fraction, 0, 1);
  if (section === null || offset === null || fraction === null) return null;
  return { section: Math.floor(section), offset, fraction };
}

export function parseBookmark(d: unknown): BookmarkData | null {
  if (!isObj(d)) return null;
  const work = str(d.work, 200);
  const file = str(d.file, 200);
  const positionSec = num(d.positionSec, 0, 1e7);
  const title = str(d.title, 200);
  const note = str(d.note, 10_000);
  const createdAt = num(d.createdAt, 0, 1e15);
  if (!work || !file || positionSec === null || title === null || note === null || createdAt === null)
    return null;
  return { work, file, positionSec, title, note, createdAt };
}

/** Progress from another device differs enough that jumping silently would surprise the listener. */
export const PROGRESS_CONFLICT_SEC = 30;
