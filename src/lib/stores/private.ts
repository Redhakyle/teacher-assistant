import { writable, derived } from 'svelte/store';
import { db } from '../db/db';
import { live } from './data';
import { settings } from './settings';
import { balanceOf, type Balance } from '../domain/private';
import type { PrivateStudent, PrivateSession, PrivatePayment } from '../db/types';

// Private data stores. Only Private screens subscribe to them, so High School screens never even query these tables.
const alive = <T extends { deleted?: 0 | 1 }>(l: T[]) => l.filter((x) => !x.deleted);
const byName = new Intl.Collator(['ar', 'en'], { sensitivity: 'base', numeric: true });

export const privStudents = live(async () => alive(await db.privateStudents.toArray()).sort((a, b) => byName.compare(a.name, b.name)), [] as PrivateStudent[]);
export const privSessions = live(async () => alive(await db.privateSessions.toArray()).sort((a, b) => b.date.localeCompare(a.date)), [] as PrivateSession[]);
export const privPayments = live(async () => alive(await db.privatePayments.toArray()).sort((a, b) => b.date.localeCompare(a.date)), [] as PrivatePayment[]);

export const balances = derived([privStudents, privSessions, privPayments], ([$st, $se, $pa]) => {
  const m = new Map<string, Balance>();
  for (const s of $st) m.set(s.id, balanceOf(s, $se.filter((x) => x.studentId === s.id), $pa.filter((x) => x.studentId === s.id)));
  return m;
});

// ---------- optional PIN lock ----------
// Unlocked only in memory: reopening the app, or switching away from it, locks the Private section again.
export const unlocked = writable(false);
export const locked = derived([settings, unlocked], ([$s, $u]) => !!$s.pinHash && !$u);
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) unlocked.set(false); });
}
