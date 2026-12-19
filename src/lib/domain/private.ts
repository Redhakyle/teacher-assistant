import { save, patch, softDelete, restore } from '../db/repo';
import { db } from '../db/db';
import type { PrivateStudent, PrivateSession, PrivatePayment } from '../db/types';

/**
 * Private / VIP lessons. Kept completely apart from High School: only Private screens import this file.
 *
 * Pricing (shown to the teacher in Settings):
 *  - Only sessions marked Taught are charged. Cancelled sessions are never charged and never count as hours.
 *  - No package: owed = hours taught x hourly rate.
 *  - Package "H hours for P DA": the first H hours taught cost P / H per hour; every hour after that costs the hourly rate.
 *  - Balance = owed - paid. Positive: the student owes you. Negative: the student has credit.
 */
type Pricing = Pick<PrivateStudent, 'hourlyRate' | 'package'>;

const live = <T extends { deleted?: 0 | 1 }>(l: T[]) => l.filter((x) => !x.deleted);

export function hoursTaught(sessions: Pick<PrivateSession, 'status' | 'durationMinutes' | 'deleted'>[]) {
  return live(sessions).filter((s) => s.status === 'taught').reduce((a, s) => a + s.durationMinutes, 0) / 60;
}

const pkgRate = (p: NonNullable<PrivateStudent['package']>) => (p.hours > 0 ? p.price / p.hours : 0);
const hasPkg = (s: Pricing) => !!s.package && s.package.hours > 0;

/** Cost of `hours` of teaching for this student. */
export function costOf(s: Pricing, hours: number) {
  if (!hasPkg(s)) return hours * s.hourlyRate;
  const p = s.package!;
  const inPkg = Math.min(hours, p.hours);
  return inPkg * pkgRate(p) + Math.max(0, hours - p.hours) * s.hourlyRate;
}

/** How many hours an amount pays for (inverse of costOf). An estimate when two rates apply. */
export function hoursFor(s: Pricing, amount: number) {
  if (!hasPkg(s)) return s.hourlyRate > 0 ? amount / s.hourlyRate : 0;
  const p = s.package!;
  const r = pkgRate(p);
  if (amount <= p.price) return r > 0 ? amount / r : 0;
  return p.hours + (s.hourlyRate > 0 ? (amount - p.price) / s.hourlyRate : 0);
}

export interface Balance {
  hoursTaught: number; hoursPaid: number; hoursPaidIsEstimate: boolean;
  owed: number; paid: number; balance: number;
  status: 'owing' | 'settled' | 'credit'; paidRatio: number; sessionsTaught: number; sessionsCancelled: number;
}
const round2 = (x: number) => Math.round(x * 100) / 100;

export function balanceOf(s: Pricing, sessions: Pick<PrivateSession, 'status' | 'durationMinutes' | 'deleted'>[], payments: Pick<PrivatePayment, 'amount' | 'deleted'>[]): Balance {
  const h = hoursTaught(sessions);
  const owed = round2(costOf(s, h));
  const paid = round2(live(payments).reduce((a, p) => a + p.amount, 0));
  const balance = round2(owed - paid);
  return {
    hoursTaught: h, hoursPaid: round2(hoursFor(s, paid)),
    hoursPaidIsEstimate: hasPkg(s) && pkgRate(s.package!) !== s.hourlyRate,
    owed, paid, balance,
    // Less than 1 DA either way counts as settled.
    status: balance >= 1 ? 'owing' : balance <= -1 ? 'credit' : 'settled',
    paidRatio: owed > 0 ? Math.min(1, paid / owed) : paid > 0 ? 1 : 0,
    sessionsTaught: live(sessions).filter((x) => x.status === 'taught').length,
    sessionsCancelled: live(sessions).filter((x) => x.status === 'cancelled').length
  };
}

/** Durations: quick picks plus custom in 15-minute steps. */
export const QUICK_DURATIONS = [60, 90, 120];
export const DURATION_STEP = 15;
export const fmtDuration = (min: number) => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

// ---------- storage ----------
export const addStudent = (s: Omit<PrivateStudent, 'id' | 'createdAt' | 'updatedAt'>) => save<PrivateStudent>('privateStudents', s);
export const updateStudent = (id: string, ch: Partial<PrivateStudent>) => patch<PrivateStudent>('privateStudents', id, ch);
export const addSession = (s: Omit<PrivateSession, 'id' | 'createdAt' | 'updatedAt'>) => save<PrivateSession>('privateSessions', s);
export const saveSession = (s: Partial<PrivateSession> & Omit<PrivateSession, 'id' | 'createdAt' | 'updatedAt'>) =>
  s.id ? patch<PrivateSession>('privateSessions', s.id, s) : save<PrivateSession>('privateSessions', s);
export const savePayment = (p: Partial<PrivatePayment> & Omit<PrivatePayment, 'id' | 'createdAt' | 'updatedAt'>) =>
  p.id ? patch<PrivatePayment>('privatePayments', p.id, p) : save<PrivatePayment>('privatePayments', p);
export async function remove(table: 'privateSessions' | 'privatePayments', id: string) { await softDelete(table, [id]); return () => restore(table, [id]); }
/**
 * Delete a student with all their lessons, payments and timetable sessions (Update 6: no orphan session),
 * in ONE transaction (all or nothing); returns undo.
 */
export async function deleteStudent(id: string, sessionIds: string[], paymentIds: string[]) {
  const all = ['privateStudents', 'privateSessions', 'privatePayments', 'timetableSessions'] as const;
  const tt = (await db.timetableSessions.where('classId').equals(id).toArray()).filter((s) => !s.deleted).map((s) => s.id);
  const run = (fn: typeof softDelete) => db.transaction('rw', [...all.map((t) => db.table(t)), db.outbox], async () => {
    await fn('privateSessions', sessionIds);
    await fn('privatePayments', paymentIds);
    await fn('timetableSessions', tt);
    await fn('privateStudents', [id]);
  });
  await run(softDelete);
  return () => run(restore);
}
/** Live timetable sessions of a class or VIP student (for the delete warning). */
export const countTtSessions = async (classId: string) => (await db.timetableSessions.where('classId').equals(classId).toArray()).filter((s) => !s.deleted).length;

// ---------- PIN (hashed with a random salt, never stored in plain text) ----------
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function sha(salt: string, pin: string) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`))); }
export async function hashPin(pin: string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  return `${salt}:${await sha(salt, pin)}`;
}
export async function checkPin(pin: string, stored: string) {
  const [salt, h] = stored.split(':');
  return !!salt && !!h && (await sha(salt, pin)) === h;
}
export const validPin = (p: string) => /^\d{4,6}$/.test(p);
