import {
  collection, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, where, writeBatch,
  type Firestore, type QueryDocumentSnapshot, type Unsubscribe
} from 'firebase/firestore';
import type { TeacherDB } from '../db/db';
import { SYNC_TABLES, toRemote, fromRemote, remoteWins, dedupeOutbox, cursorKey, laterCursor, type SyncTable } from './merge';

/** Small key-value store for cursors (localStorage in the app, a Map in tests). */
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export interface EngineEvents {
  /** A push or pull started / finished. */
  onBusy?: (busy: boolean) => void;
  /** Settings arrived from the cloud (the app reloads its settings store). */
  onSettings?: () => void;
  /** A change the server refused that is not just "the cloud copy is newer" (e.g. a name too long). */
  onRejected?: (table: string, id: string, err: unknown) => void;
  onError?: (err: unknown) => void;
  /** First snapshot of every table has been applied. */
  onCaughtUp?: () => void;
}

const BATCH = 400; // Firestore allows 500 writes per batch.
const PUSH_TIMEOUT = 30_000;

/**
 * Two-way sync between the local Dexie database and users/{uid}/... in Firestore.
 *
 * Push: every local write is queued in `outbox` (same transaction as the write, see db/repo.ts).
 *       The engine sends the newest copy of each queued record in batches, and removes the queue
 *       entries only once the server has accepted them. Offline, nothing is lost: the queue waits.
 * Pull: one listener per table, asking only for documents whose `_serverAt` is after the last one
 *       seen on this device (stored as a cursor). So a device reads each change once, which keeps
 *       a single teacher well inside the free Spark plan.
 */
export class SyncEngine {
  private unsubs: Unsubscribe[] = [];
  private pushing: Promise<void> | null = null;
  private again = false;
  private firstSnapshots = new Set<string>();

  constructor(private db: TeacherDB, private fs: Firestore, private uid: string, private kv: KV, private ev: EngineEvents = {}) {}

  private ref(table: string, id: string) { return doc(this.fs, 'users', this.uid, table, id); }

  // ---------- push ----------
  /** Send everything waiting in the outbox. Concurrent calls are merged into one run. */
  push(): Promise<void> {
    if (this.pushing) { this.again = true; return this.pushing; }
    this.pushing = (async () => {
      this.ev.onBusy?.(true);
      try {
        do { this.again = false; while (await this.pushBatch()) { /* next batch */ } } while (this.again);
      } catch (e) { this.ev.onError?.(e); throw e; }
      finally { this.pushing = null; this.ev.onBusy?.(false); }
    })();
    return this.pushing;
  }

  /** Returns true if it sent something (so there may be more). */
  private async pushBatch(): Promise<boolean> {
    const entries = await this.db.outbox.orderBy('seq').limit(BATCH).toArray();
    if (!entries.length) return false;
    const groups = dedupeOutbox(entries);
    const items: { table: SyncTable; id: string; data: Record<string, unknown> }[] = [];
    for (const g of groups) {
      const rec = await this.db.table(g.table).get(g.id);
      if (rec) items.push({ table: g.table as SyncTable, id: g.id, data: { ...toRemote(g.table as SyncTable, rec), _serverAt: serverTimestamp() } });
    }
    const seqs = entries.map((e) => e.seq!).filter((s) => s !== undefined);
    if (items.length) {
      try {
        const b = writeBatch(this.fs);
        for (const it of items) b.set(this.ref(it.table, it.id), it.data);
        await timeout(b.commit(), PUSH_TIMEOUT);
      } catch (e) {
        if (code(e) !== 'permission-denied') throw e;
        // One document in the batch was refused: send them one by one to find which.
        for (const it of items) {
          try { await timeout(setDoc(this.ref(it.table, it.id), it.data), PUSH_TIMEOUT); }
          catch (err) {
            if (code(err) !== 'permission-denied') throw err;
            if (!(await this.cloudIsNewer(it.table, it.id, it.data.updatedAt as number))) this.ev.onRejected?.(it.table, it.id, err);
            // Either way, retrying the same data cannot succeed: drop it from the queue.
          }
        }
      }
    }
    await this.db.outbox.bulkDelete(seqs);
    return true;
  }

  /** The rules refuse writes older than the cloud copy (last-write-wins). Then the pull will bring the newer copy. */
  private async cloudIsNewer(table: string, id: string, updatedAt: number) {
    try { const s = await getDoc(this.ref(table, id)); return s.exists() && (s.data().updatedAt as number) > updatedAt; }
    catch { return false; }
  }

  // ---------- pull ----------
  /** Start listening for changes made on other devices. */
  start() {
    this.stop();
    for (const table of SYNC_TABLES) {
      const raw = this.kv.getItem(cursorKey(this.uid, table));
      const [s, n] = raw ? raw.split(':').map(Number) : [0, 0];
      const q = query(collection(this.fs, 'users', this.uid, table), where('_serverAt', '>', new Timestamp(s, n)), orderBy('_serverAt'));
      this.unsubs.push(onSnapshot(q, (snap) => {
        // Our own writes echo back first with a pending server time: skip them until confirmed.
        const docs = snap.docChanges().filter((c) => c.type !== 'removed' && !c.doc.metadata.hasPendingWrites).map((c) => c.doc);
        this.apply(table, docs).then(() => {
          if (!this.firstSnapshots.has(table)) { this.firstSnapshots.add(table); if (this.firstSnapshots.size === SYNC_TABLES.length) this.ev.onCaughtUp?.(); }
        }).catch((e) => this.ev.onError?.(e));
      }, (e) => this.ev.onError?.(e)));
    }
  }

  stop() { this.unsubs.forEach((u) => u()); this.unsubs = []; this.firstSnapshots.clear(); }

  /** Write cloud changes into the local database (newer copy wins) and move the table's cursor on. */
  async apply(table: SyncTable, docs: QueryDocumentSnapshot[]) {
    if (!docs.length) return;
    let cursor: { seconds: number; nanoseconds: number } | null = null;
    const t = this.db.table(table);
    let settingsChanged = false;
    // Not through repo.ts on purpose: these changes came from the cloud and must not be queued to go back.
    await this.db.transaction('rw', t, async () => {
      for (const d of docs) {
        const data = d.data();
        const at = data._serverAt as Timestamp | null;
        if (at) cursor = laterCursor(cursor, { seconds: at.seconds, nanoseconds: at.nanoseconds });
        const local = await t.get(d.id);
        const remote = fromRemote(table, data, local);
        if (remoteWins(local, remote)) { await t.put(remote); if (table === 'settings') settingsChanged = true; }
      }
    });
    if (cursor) this.kv.setItem(cursorKey(this.uid, table), `${(cursor as Timestamp).seconds}:${(cursor as Timestamp).nanoseconds}`);
    if (settingsChanged) this.ev.onSettings?.();
  }
}

const code = (e: unknown) => (e as { code?: string })?.code;
function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(Object.assign(new Error('Sync timed out'), { code: 'timeout' })), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}
