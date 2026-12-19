import { HIGH_SCHOOL_TABLES, PRIVATE_TABLES, SHARED_TABLES } from '../db/db';

/**
 * Sync rules (pure functions, no Firebase here so they are easy to test).
 *
 * Cloud layout: every record is one Firestore document at users/{uid}/{table}/{id},
 * with the same fields as the local record plus `_serverAt` (the server's clock at the write).
 *
 * Conflicts:
 *  - Taps (+1/-1) are their own small append-only documents with unique ids, so taps from two
 *    devices never overwrite each other: both are kept and scores are computed from all of them.
 *  - Editable records (names, marks, attendance of a day, settings...) are LAST-WRITE-WINS on the
 *    record's `updatedAt` (set by the device that made the change). A copy only replaces another
 *    if its `updatedAt` is newer. The security rules apply the same test on the server, so an old
 *    offline edit can never overwrite a newer one in the cloud.
 *  - Nothing is ever hard-deleted: deletions are `deleted: 1` and sync like any other change.
 *  - Pulls use `_serverAt` (not device clocks) to find what changed, so a device with a wrong
 *    clock can't make changes invisible to the other device.
 */

export const SYNC_TABLES = [...HIGH_SCHOOL_TABLES, ...PRIVATE_TABLES, ...SHARED_TABLES, 'settings'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

type Rec = { id: string; updatedAt: number; [k: string]: unknown };

/** Settings that belong to one device only and are never synced. */
const DEVICE_ONLY_SETTINGS = ['notifications'] as const;

/** Local record -> cloud document data (without `_serverAt`, which the caller adds). */
export function toRemote(table: SyncTable, rec: Rec): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) if (v !== undefined) out[k] = v;
  if (table === 'settings') for (const k of DEVICE_ONLY_SETTINGS) delete out[k];
  return out;
}

/** Cloud document data -> local record. `local` is the current local copy (for device-only settings). */
export function fromRemote(table: SyncTable, data: Record<string, unknown>, local?: Rec): Rec {
  const { _serverAt: _s, ...rest } = data;
  const rec = rest as Rec;
  if (table === 'settings' && local) for (const k of DEVICE_ONLY_SETTINGS) if (k in local) rec[k] = local[k];
  return rec;
}

/** Last-write-wins: take the cloud copy only if it is strictly newer (a tie keeps the local copy). */
export const remoteWins = (local: Pick<Rec, 'updatedAt'> | undefined, remote: Pick<Rec, 'updatedAt'>) =>
  !local || remote.updatedAt > local.updatedAt;

/** One record per (table, id): the outbox can list the same record many times. */
export function dedupeOutbox<T extends { seq?: number; table: string; id: string }>(entries: T[]) {
  const byKey = new Map<string, { table: string; id: string; seqs: number[] }>();
  for (const e of entries) {
    const k = e.table + '/' + e.id;
    const g = byKey.get(k) ?? { table: e.table, id: e.id, seqs: [] };
    if (e.seq !== undefined) g.seqs.push(e.seq);
    byKey.set(k, g);
  }
  return [...byKey.values()];
}

/** Cursor = the newest `_serverAt` seen, kept as "seconds:nanoseconds" so no precision is lost. */
export const cursorKey = (uid: string, table: string) => `ta.sync.cursor.${uid}.${table}`;
export function laterCursor(a: { seconds: number; nanoseconds: number } | null, b: { seconds: number; nanoseconds: number }) {
  if (!a) return b;
  return b.seconds > a.seconds || (b.seconds === a.seconds && b.nanoseconds > a.nanoseconds) ? b : a;
}
