import { db, type DataTable } from './db';
import { ulid } from './ulid';
import type { BaseRecord } from './types';

type NewRecord<T extends BaseRecord> = Omit<T, 'id' | 'createdAt' | 'updatedAt'> & Partial<BaseRecord>;

/**
 * Data-access layer. All writes go through here so that every change:
 *  1. gets a stable id and a fresh `updatedAt` (used for last-write-wins sync),
 *  2. is queued in the `outbox` in the same transaction (so sync never misses a write).
 */
export async function save<T extends BaseRecord>(table: DataTable, rec: NewRecord<T>): Promise<T> {
  return (await saveMany<T>(table, [rec]))[0];
}

export async function saveMany<T extends BaseRecord>(table: DataTable, recs: NewRecord<T>[]): Promise<T[]> {
  const now = Date.now();
  const full = recs.map((r) => ({
    ...r,
    id: r.id ?? ulid(now),
    createdAt: r.createdAt ?? now,
    updatedAt: now,
    deleted: r.deleted ?? 0
  })) as unknown as T[];
  const t = db.table(table);
  await db.transaction('rw', t, db.outbox, async () => {
    await t.bulkPut(full);
    await db.outbox.bulkAdd(full.map((r) => ({ table, id: r.id, at: now })));
  });
  return full;
}

export async function patch<T extends BaseRecord>(table: DataTable, id: string, changes: Partial<T>): Promise<void> {
  const now = Date.now();
  const t = db.table(table);
  await db.transaction('rw', t, db.outbox, async () => {
    await t.update(id, { ...changes, updatedAt: now });
    await db.outbox.add({ table, id, at: now });
  });
}

/** Soft delete (kept for sync and undo). */
export const softDelete = (table: DataTable, ids: string[]) => setDeleted(table, ids, 1);
export const restore = (table: DataTable, ids: string[]) => setDeleted(table, ids, 0);

async function setDeleted(table: DataTable, ids: string[], deleted: 0 | 1) {
  const now = Date.now();
  const t = db.table(table);
  await db.transaction('rw', t, db.outbox, async () => {
    for (const id of ids) await t.update(id, { deleted, updatedAt: now });
    await db.outbox.bulkAdd(ids.map((id) => ({ table, id, at: now })));
  });
}

/**
 * Write full rows of several tables in ONE transaction (with their outbox entries), all with the same fresh
 * `updatedAt`. Used where a change must never be left half done (delete to trash, restore): either every row
 * is written or none is. Rows replace the stored copy whole, so a field left out (e.g. `trashId`) is removed.
 */
export async function putAll(changes: { table: DataTable; rows: BaseRecord[] }[]): Promise<number> {
  const now = Date.now();
  const used = changes.filter((c) => c.rows.length);
  if (!used.length) return now;
  const tables = [...new Set(used.map((c) => c.table))].map((t) => db.table(t));
  await db.transaction('rw', [...tables, db.outbox], async () => {
    for (const c of used) {
      await db.table(c.table).bulkPut(c.rows.map((r) => ({ ...r, updatedAt: now })));
      await db.outbox.bulkAdd(c.rows.map((r) => ({ table: c.table, id: r.id, at: now })));
    }
  });
  return now;
}

/** All live (not deleted) rows of a table. */
export async function all<T extends BaseRecord>(table: DataTable): Promise<T[]> {
  return (await db.table(table).toArray()).filter((r: T) => !r.deleted);
}

export async function pendingChanges(): Promise<number> {
  return db.outbox.count();
}
