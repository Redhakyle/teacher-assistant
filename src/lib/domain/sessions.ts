import { db } from '../db/db';
import { save, patch, softDelete, restore, putAll } from '../db/repo';
import { ulid } from '../db/ulid';
import type { TimetableSession, SessionException } from '../db/types';
import { addDays } from './schedule';

/**
 * Update 6 timetable sessions (classes and VIP). All writes go through repo (outbox -> Firebase sync).
 * Every change to a session is ONE whole-row write in one Dexie transaction (with its outbox entry), so a
 * failed write leaves nothing half saved. A sync failure leaves the row in the outbox (retried; the sync chip
 * shows the error). Functions that change something return an undo.
 */
export type SessionInput = Omit<TimetableSession, 'id' | 'createdAt' | 'updatedAt' | 'exceptions' | 'deleted'>;
export type Undo = () => Promise<void>;

export const addSession = (s: SessionInput) => save<TimetableSession>('timetableSessions', { ...s, exceptions: {} });
export const updateSession = (id: string, ch: Partial<TimetableSession>) => patch<TimetableSession>('timetableSessions', id, ch);
/** Whole series to "deleted" (soft, synced). Returns undo. */
export async function deleteSession(id: string): Promise<Undo> { await softDelete('timetableSessions', [id]); return () => restore('timetableSessions', [id]); }

const put = async (rows: TimetableSession[]) => { await putAll([{ table: 'timetableSessions', rows }]); };
/** Read-modify-write in one transaction. `fn` returns the rows to write (or null for nothing). Undo puts the old row back. */
async function change(id: string, fn: (s: TimetableSession) => TimetableSession[] | null): Promise<Undo> {
  return db.transaction('rw', db.timetableSessions, db.outbox, async () => {
    const s = await db.timetableSessions.get(id);
    if (!s || s.deleted) throw new Error('session-missing');
    const rows = fn(structuredClone(s));
    if (rows) await put(rows);
    const added = (rows ?? []).filter((r) => r.id !== id);
    return () => put([s, ...added.map((r) => ({ ...r, deleted: 1 as const }))]);
  });
}

// ---------- "This session only" (an entry in `exceptions`, never a copy of the session) ----------
/** Set (or clear, with null) the exception of one date. */
export const setException = (id: string, date: string, ex: SessionException | null) => change(id, (s) => {
  const exceptions = { ...(s.exceptions ?? {}) };
  if (ex) exceptions[date] = ex; else delete exceptions[date];
  return [{ ...s, exceptions }];
});
export const cancelDate = (id: string, date: string) => setException(id, date, { cancelled: true });
export const restoreDate = (id: string, date: string) => setException(id, date, null);

/** The exception for a one-date change: only what differs from the series (null = same as the series). */
export function overrideFor(s: Pick<TimetableSession, 'startMin' | 'endMin' | 'room' | 'notes'>, ch: { startMin: number; endMin: number; room?: string; notes?: string }): SessionException | null {
  const ex: { startMin?: number; endMin?: number; room?: string; notes?: string } = {};
  if (ch.startMin !== s.startMin) ex.startMin = ch.startMin;
  if (ch.endMin !== s.endMin) ex.endMin = ch.endMin;
  if ((ch.room ?? '') !== (s.room ?? '')) ex.room = ch.room ?? '';
  if (ch.notes !== undefined && ch.notes !== (s.notes ?? '')) ex.notes = ch.notes;
  return Object.keys(ex).length ? ex : null;
}

// ---------- "This and following" ----------
/**
 * From `date` on, the series becomes `data`: the old series ends the day before and a new one starts on
 * `date` (both written together). Exceptions from `date` on move to the new series when the weekday stays.
 * On the series' first date this is the same as editing the whole series.
 */
export const splitSeries = (id: string, date: string, data: SessionInput) => change(id, (s) => {
  if (s.recurrence.type !== 'weekly' || date <= s.recurrence.startDate) return [{ ...s, ...data }];
  const before: Record<string, SessionException> = {}, after: Record<string, SessionException> = {};
  for (const [d, e] of Object.entries(s.exceptions ?? {})) (d < date ? before : after)[d] = e;
  const now = Date.now();
  const next = { ...data, id: ulid(now), createdAt: now, updatedAt: now, deleted: 0 as const, exceptions: data.weekday === s.weekday ? after : {} } as TimetableSession;
  return [{ ...s, recurrence: { ...s.recurrence, endDate: addDays(date, -1) }, exceptions: before }, next];
});

/** Delete `date` and every later date: the series ends the day before (on its first date: the whole series goes). */
export const endSeriesBefore = (id: string, date: string) => change(id, (s) => {
  if (s.recurrence.type !== 'weekly' || date <= s.recurrence.startDate) return [{ ...s, deleted: 1 }];
  const exceptions = Object.fromEntries(Object.entries(s.exceptions ?? {}).filter(([d]) => d < date));
  return [{ ...s, recurrence: { ...s.recurrence, endDate: addDays(date, -1) }, exceptions }];
});
