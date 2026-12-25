import { decodeHlc, encodeHlc, receiveHlc, tickHlc, type Hlc } from '../domain/hlc';
import type { Clock } from '../domain/ports';
import { recordId, wins, type SyncKind, type SyncRecord } from '../domain/sync';

/** The remote side (e.g. Supabase). Pushes are idempotent; the server keeps the higher HLC per record. */
export interface SyncTransport {
  push(records: SyncRecord[]): Promise<void>;
  /** Records changed after `cursor` (a server sequence, never a timestamp), oldest first. */
  pull(cursor: string | null, limit: number): Promise<{ records: SyncRecord[]; cursor: string | null }>;
}

/** Local copy of every record this device knows, plus sync bookkeeping. */
export interface StoredRecord extends SyncRecord {
  /** HLC last pushed (or received); the record needs a push while hlc > pushedHlc. */
  pushedHlc: string;
  /** False while a remote record waits for its book to exist on this device. */
  applied: boolean;
}

export interface SyncStore {
  getClock(): Promise<Hlc | null>;
  saveClock(clock: Hlc): Promise<void>;
  get(id: string): Promise<StoredRecord | undefined>;
  put(records: StoredRecord[]): Promise<void>;
  listUnpushed(): Promise<StoredRecord[]>;
  listUnapplied(): Promise<StoredRecord[]>;
  getCursor(): Promise<string | null>;
  setCursor(cursor: string | null): Promise<void>;
}

/** Translates between local data (Dexie) and sync records. */
export interface SyncBridge {
  /**
   * Current local state of a record: data, null for a deletion to propagate
   * (bookmarks), or undefined to push nothing (e.g. a book removed from this
   * device only: other devices keep their copy).
   */
  snapshot(kind: SyncKind, key: string): Promise<unknown>;
  /** Writes a remote record locally. 'missing': the book isn't on this device (yet). */
  apply(record: SyncRecord): Promise<'applied' | 'missing'>;
}

export interface SyncReport {
  pushed: number;
  received: number;
  applied: number;
}

const PAGE = 500;

export class SyncEngine {
  private clock: Hlc | null = null;
  private running: Promise<SyncReport> | null = null;

  constructor(
    private readonly deps: { store: SyncStore; bridge: SyncBridge; clock: Clock; nodeId: () => string },
  ) {}

  private async now(): Promise<Hlc> {
    this.clock ??= (await this.deps.store.getClock()) ?? { wall: 0, counter: 0, node: this.deps.nodeId() };
    return this.clock;
  }

  /** Records a local change. Cheap: data is read at push time, so many changes collapse into one push. */
  async markLocal(kind: SyncKind, key: string): Promise<void> {
    this.clock = tickHlc(await this.now(), this.deps.clock.now());
    await this.deps.store.saveClock(this.clock);
    const id = recordId({ kind, key });
    const current = await this.deps.store.get(id);
    await this.deps.store.put([
      {
        kind,
        key,
        hlc: encodeHlc(this.clock),
        deleted: false,
        data: null,
        pushedHlc: current?.pushedHlc ?? '',
        applied: true,
      },
    ]);
  }

  /**
   * Records data that existed before sync was turned on. Its clock is the
   * time of the change itself, so an older position here never beats a newer
   * one already synced from another device.
   */
  async markExisting(records: { kind: SyncKind; key: string; changedAt: number }[]): Promise<void> {
    const node = (await this.now()).node;
    const out: StoredRecord[] = [];
    for (const { kind, key, changedAt } of records) {
      if (await this.deps.store.get(recordId({ kind, key }))) continue;
      const hlc = encodeHlc({ wall: Math.max(0, Math.floor(changedAt)), counter: 0, node });
      out.push({ kind, key, hlc, deleted: false, data: null, pushedHlc: '', applied: true });
    }
    await this.deps.store.put(out);
  }

  /** Push local changes, then pull remote ones. Concurrent calls share one run. */
  sync(transport: SyncTransport): Promise<SyncReport> {
    this.running ??= this.run(transport).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(transport: SyncTransport): Promise<SyncReport> {
    const { store, bridge } = this.deps;
    const report: SyncReport = { pushed: 0, received: 0, applied: 0 };

    // Push.
    const unpushed = await store.listUnpushed();
    if (unpushed.length > 0) {
      const outgoing: StoredRecord[] = [];
      for (const r of unpushed) {
        const data = await bridge.snapshot(r.kind, r.key);
        if (data === undefined) await store.put([{ ...r, pushedHlc: r.hlc }]);
        else outgoing.push({ ...r, data, deleted: data === null });
      }
      for (let i = 0; i < outgoing.length; i += PAGE) {
        await transport.push(
          outgoing
            .slice(i, i + PAGE)
            .map(({ kind, key, hlc, deleted, data }) => ({ kind, key, hlc, deleted, data })),
        );
      }
      // Only mark what was pushed; a change made meanwhile has a newer hlc and stays pending.
      for (const r of outgoing) {
        const latest = await store.get(recordId(r));
        if (latest?.hlc === r.hlc) await store.put([{ ...r, pushedHlc: r.hlc }]);
      }
      report.pushed = outgoing.length;
    }

    // Pull.
    let cursor = await store.getCursor();
    for (;;) {
      const page = await transport.pull(cursor, PAGE);
      for (const remote of page.records) {
        report.received++;
        const remoteHlc = decodeHlc(remote.hlc);
        if (!remoteHlc) continue;
        this.clock = receiveHlc(await this.now(), remoteHlc, this.deps.clock.now());
        const local = await store.get(recordId(remote));
        if (!wins(remote, local)) continue;
        const result = await bridge.apply(remote);
        if (result === 'applied') report.applied++;
        await store.put([{ ...remote, pushedHlc: remote.hlc, applied: result === 'applied' }]);
      }
      cursor = page.cursor ?? cursor;
      await store.setCursor(cursor);
      if (page.records.length < PAGE) break;
    }
    if (this.clock) await store.saveClock(this.clock);
    report.applied += await this.applyPending();
    return report;
  }

  /** Applies remote records whose book was missing (call after an import). */
  async applyPending(): Promise<number> {
    let applied = 0;
    for (const r of await this.deps.store.listUnapplied()) {
      if ((await this.deps.bridge.apply(r)) === 'applied') {
        applied++;
        await this.deps.store.put([{ ...r, applied: true }]);
      }
    }
    return applied;
  }
}
