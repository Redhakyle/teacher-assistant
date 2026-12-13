import type { Category, AttendanceStatus } from '../db/types';
import type { AppSettings, Rounding } from './settings';
import { CATEGORIES } from '../db/types';

/**
 * Continuous assessment scoring (FIXED formula, editable parameters).
 *
 *   step  = weight / maxPenalties          (value of one tap)
 *   net   = sum of event values            (+1 per plus, -1 per minus; attendance: absent -1, late -0.5, justified 0)
 *   score = clamp(weight + net * step, 0, weight)
 *
 * Every student starts at full marks. Minuses take points away, pluses give them back,
 * the score never goes below 0 or above the weight.
 */
export function categoryScore(net: number, weight: number, maxPenalties: number): number {
  if (weight <= 0) return 0;
  const step = weight / Math.max(1, maxPenalties);
  return Math.min(weight, Math.max(0, weight + net * step));
}

export function roundMark(x: number, r: Rounding): number {
  const step = r === 'none' ? 0 : Number(r);
  if (!step) return x;
  return Math.round((x + 1e-9) / step) * step;
}

export interface CategoryTally { plus: number; minus: number; net: number }
export type Tallies = Record<Category, CategoryTally>;

export function emptyTallies(): Tallies {
  return Object.fromEntries(CATEGORIES.map((c) => [c, { plus: 0, minus: 0, net: 0 }])) as Tallies;
}

/** Tally events (already filtered to one student and one semester, not deleted). */
export function tally(events: { category: Category; value: number }[]): Tallies {
  const t = emptyTallies();
  for (const e of events) {
    const c = t[e.category];
    if (!c) continue;
    c.net += e.value;
    if (e.value > 0) c.plus += 1; else if (e.value < 0) c.minus += 1;
  }
  return t;
}

/**
 * Tally taps plus attendance. Attendance records are not stored as events: each record's status is
 * converted with the *current* attendance values (absent -1, late -0.5, justified 0 by default), so
 * changing those values in Settings re-scores past sessions, and changing a status never double-counts.
 * Absent and late count as minuses in the raw counts.
 */
export function tallyWithAttendance(
  events: { category: Category; value: number }[],
  records: { status: AttendanceStatus }[],
  values: AppSettings['attendanceValues']
): Tallies {
  const t = tally(events);
  for (const r of records) {
    if (r.status === 'present') continue;
    const v = values[r.status];
    t.attendance.net += v;
    if (v < 0) t.attendance.minus += 1; else if (v > 0) t.attendance.plus += 1;
  }
  return t;
}

/** Attendance rate in % (present + late over all recorded sessions); null if nothing recorded. */
export function attendanceRate(records: { status: AttendanceStatus }[]): number | null {
  if (!records.length) return null;
  const ok = records.filter((r) => r.status === 'present' || r.status === 'late').length;
  return Math.round((ok / records.length) * 100);
}

export function caMark(t: Tallies, s: Pick<AppSettings, 'weights' | 'maxPenalties' | 'rounding'>) {
  const scores = Object.fromEntries(
    CATEGORIES.map((c) => [c, categoryScore(t[c].net, s.weights[c], s.maxPenalties[c])])
  ) as Record<Category, number>;
  const total = CATEGORIES.reduce((a, c) => a + scores[c], 0);
  const max = CATEGORIES.reduce((a, c) => a + s.weights[c], 0);
  return { scores, total: roundMark(total, s.rounding), max };
}
