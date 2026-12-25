import { describe, expect, it } from 'vitest';
import { SyncEngine, type SyncBridge } from '../../src/application/syncEngine';
import { decodeHlc, encodeHlc, receiveHlc, tickHlc, type Hlc } from '../../src/domain/hlc';
import {
  parseBookmark,
  parsePlayback,
  parseReading,
  parseWork,
  recordId,
  type SyncKind,
  type SyncRecord,
} from '../../src/domain/sync';
import { FakeClock, MemorySyncStore, MemorySyncServer } from '../support/fakes';

describe('HLC', () => {
  const a: Hlc = { wall: 1000, counter: 0, node: 'a' };
  it('ticks with the wall clock, or increments the counter when time stands still or goes back', () => {
    expect(tickHlc(a, 2000)).toEqual({ wall: 2000, counter: 0, node: 'a' });
    expect(tickHlc(a, 500)).toEqual({ wall: 1000, counter: 1, node: 'a' });
  });
  it('moves past remote timestamps but ignores clocks more than a day ahead', () => {
    expect(receiveHlc(a, { wall: 5000, counter: 3, node: 'b' }, 1200)).toEqual({
      wall: 5000,
      counter: 4,
      node: 'a',
    });
    const future = { wall: 1200 + 2 * 86_400_000, counter: 0, node: 'b' };
    expect(receiveHlc(a, future, 1200)).toEqual({ wall: 1200, counter: 1, node: 'a' });
  });
  it('encodes to strings that sort like the clock', () => {
    const s1 = encodeHlc({ wall: 999, counter: 12, node: 'z' });
    const s2 = encodeHlc({ wall: 1000, counter: 0, node: 'a' });
    expect(s1 < s2).toBe(true);
    expect(decodeHlc(s2)).toEqual({ wall: 1000, counter: 0, node: 'a' });
    expect(decodeHlc('garbage')).toBeNull();
  });
});

describe('payload validation', () => {
  it('accepts well-formed payloads and drops anything else', () => {
    expect(parsePlayback({ file: 'f', positionSec: 10, playbackRate: 1.5, completed: false })).toBeTruthy();
    expect(parsePlayback({ file: 'f', positionSec: -1, playbackRate: 1, completed: false })).toBeNull();
    expect(parseReading({ section: 2.7, offset: 0.5, fraction: 0.3 })).toEqual({
      section: 2,
      offset: 0.5,
      fraction: 0.3,
    });
    expect(parseReading({ section: 1, offset: 2, fraction: 0 })).toBeNull();
    expect(parseWork({ title: '', author: null })).toBeNull();
    expect(parseWork({ title: 'T', author: 5 })).toEqual({ title: 'T', author: null, description: null });
    expect(
      parseBookmark({ work: 'w', file: 'f', positionSec: 1, title: 't', note: 'n', createdAt: 1 }),
    ).toBeTruthy();
    expect(parseBookmark('x')).toBeNull();
  });
});

// ── Two devices sharing an in-memory server ─────────────────────────────────

class Device implements SyncBridge {
  data = new Map<string, unknown>();
  books = new Set<string>(['book']);
  store = new MemorySyncStore();
  clock: FakeClock;
  engine: SyncEngine;
  constructor(name: string, time: number) {
    this.clock = new FakeClock(time);
    this.engine = new SyncEngine({ store: this.store, bridge: this, clock: this.clock, nodeId: () => name });
  }
  async snapshot(kind: SyncKind, key: string) {
    return this.data.get(`${kind}:${key}`) ?? null;
  }
  async apply(r: SyncRecord) {
    if (!this.books.has(r.key)) return 'missing' as const;
    if (r.deleted) this.data.delete(recordId(r));
    else this.data.set(recordId(r), r.data);
    return 'applied' as const;
  }
  async write(kind: SyncKind, key: string, value: unknown) {
    if (value === null) this.data.delete(`${kind}:${key}`);
    else this.data.set(`${kind}:${key}`, value);
    await this.engine.markLocal(kind, key);
  }
}

describe('SyncEngine', () => {
  it('propagates changes, the later write wins, deletions travel as tombstones', async () => {
    const server = new MemorySyncServer();
    const phone = new Device('phone', 1_000);
    const tablet = new Device('tablet', 5_000_000); // clocks far apart

    await phone.write('playback', 'book', { pos: 10 });
    expect(await phone.engine.sync(server)).toMatchObject({ pushed: 1 });
    expect(await tablet.engine.sync(server)).toMatchObject({ received: 1, applied: 1 });
    expect(tablet.data.get('playback:book')).toEqual({ pos: 10 });

    // Tablet edits later (in HLC order) → phone gets it, even though phone's clock is behind.
    await tablet.write('playback', 'book', { pos: 99 });
    await tablet.engine.sync(server);
    await phone.engine.sync(server);
    expect(phone.data.get('playback:book')).toEqual({ pos: 99 });

    // Phone writes after seeing tablet's change: its HLC is higher despite its slow clock.
    await phone.write('playback', 'book', { pos: 120 });
    await phone.engine.sync(server);
    await tablet.engine.sync(server);
    expect(tablet.data.get('playback:book')).toEqual({ pos: 120 });

    await tablet.write('playback', 'book', null);
    await tablet.engine.sync(server);
    await phone.engine.sync(server);
    expect(phone.data.has('playback:book')).toBe(false);
  });

  it('pushes only the latest state of many changes, and nothing when idle', async () => {
    const server = new MemorySyncServer();
    const phone = new Device('phone', 1_000);
    for (let i = 0; i < 20; i++) {
      phone.clock.advance(1000);
      await phone.write('playback', 'book', { pos: i });
    }
    expect(await phone.engine.sync(server)).toMatchObject({ pushed: 1 });
    expect(server.rows).toHaveLength(1);
    expect(await phone.engine.sync(server)).toMatchObject({ pushed: 0, applied: 0 });
  });

  it('keeps records for books not on this device and applies them after import', async () => {
    const server = new MemorySyncServer();
    const phone = new Device('phone', 1_000);
    const tablet = new Device('tablet', 2_000);
    phone.books.add('other');
    await phone.write('reading', 'other', { section: 3 });
    await phone.engine.sync(server);
    expect(await tablet.engine.sync(server)).toMatchObject({ received: 1, applied: 0 });
    tablet.books.add('other'); // user imports the same file on the tablet
    expect(await tablet.engine.applyPending()).toBe(1);
    expect(tablet.data.get('reading:other')).toEqual({ section: 3 });
  });

  it('concurrent offline edits converge to the same value on both devices', async () => {
    const server = new MemorySyncServer();
    const phone = new Device('phone', 1_000);
    const tablet = new Device('tablet', 1_000);
    await phone.write('work', 'book', { title: 'A' });
    await tablet.write('work', 'book', { title: 'B' });
    await phone.engine.sync(server);
    await tablet.engine.sync(server);
    await phone.engine.sync(server);
    expect(phone.data.get('work:book')).toEqual(tablet.data.get('work:book'));
  });
});

describe('markExisting (data from before sync was turned on)', () => {
  it('an old local position does not beat a newer one from another device', async () => {
    const server = new MemorySyncServer();
    const a = new Device('a', 2_000_000);
    const b = new Device('b', 2_000_000);
    a.data.set('playback:book', { positionSec: 500 });
    await a.engine.markLocal('playback', 'book');
    await a.engine.sync(server);
    // b listened long ago (changedAt 1_000_000) and only now signs in.
    b.data.set('playback:book', { positionSec: 10 });
    await b.engine.markExisting([{ kind: 'playback', key: 'book', changedAt: 1_000_000 }]);
    await b.engine.sync(server);
    await a.engine.sync(server);
    expect(a.data.get('playback:book')).toEqual({ positionSec: 500 });
    expect(b.data.get('playback:book')).toEqual({ positionSec: 500 });
  });

  it('a newer local position is pushed', async () => {
    const server = new MemorySyncServer();
    const a = new Device('a', 2_000_000);
    const b = new Device('b', 2_000_000);
    a.data.set('playback:book', { positionSec: 500 });
    await a.engine.markLocal('playback', 'book');
    await a.engine.sync(server);
    b.data.set('playback:book', { positionSec: 900 });
    await b.engine.markExisting([{ kind: 'playback', key: 'book', changedAt: 3_000_000 }]);
    await b.engine.sync(server);
    await a.engine.sync(server);
    expect(a.data.get('playback:book')).toEqual({ positionSec: 900 });
  });
});
