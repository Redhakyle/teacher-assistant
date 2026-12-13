import type { AssessmentEvent, AttendanceRecord, Category } from '../db/types';
import { CATEGORIES } from '../db/types';
import type { AppSettings } from './settings';
import { tallyWithAttendance, caMark, attendanceRate } from './scoring';

/** Per-student numbers for the dashboard (one class, one semester). All computed locally. */
export interface StudentSummary {
  id: string; name: string;
  ca: number; max: number; scores: Record<Category, number>;
  attRate: number | null; recentNetMinus: number;
}

const DAY = 86400000;

export function summarise(
  students: { id: string; name: string }[],
  events: Pick<AssessmentEvent, 'studentId' | 'category' | 'value' | 'date'>[],
  records: Pick<AttendanceRecord, 'studentId' | 'status' | 'date'>[],
  s: Pick<AppSettings, 'weights' | 'maxPenalties' | 'rounding' | 'attendanceValues'>,
  today = new Date()
): StudentSummary[] {
  const ev = group(events), rec = group(records);
  const since = isoDay(new Date(today.getTime() - 30 * DAY));
  return students.map((st) => {
    const e = ev.get(st.id) ?? [], r = rec.get(st.id) ?? [];
    const m = caMark(tallyWithAttendance(e, r, s.attendanceValues), s);
    // "Net minuses in the last 30 days" counts +/- taps only (minuses minus pluses).
    const recent = e.filter((x) => x.date >= since).reduce((a, x) => a + (x.value < 0 ? 1 : x.value > 0 ? -1 : 0), 0);
    return { id: st.id, name: st.name, ca: m.total, max: m.max, scores: m.scores, attRate: attendanceRate(r), recentNetMinus: recent };
  });
}

export type Reason = { kind: 'ca'; value: number } | { kind: 'att'; value: number } | { kind: 'minus'; value: number };

/** Struggling = any threshold crossed; every crossed threshold is returned as a reason. */
export function struggling(list: StudentSummary[], th: AppSettings['thresholds']) {
  return list
    .map((x) => {
      const reasons: Reason[] = [];
      // Thresholds are on a /20 scale; scale if weights do not total 20.
      if (x.ca < (th.caBelow * x.max) / 20) reasons.push({ kind: 'ca', value: x.ca });
      if (x.attRate !== null && x.attRate < th.attendanceBelowPct) reasons.push({ kind: 'att', value: x.attRate });
      if (x.recentNetMinus >= th.netMinusesIn30Days) reasons.push({ kind: 'minus', value: x.recentNetMinus });
      return { student: x, reasons };
    })
    .filter((x) => x.reasons.length)
    .sort((a, b) => b.reasons.length - a.reasons.length || a.student.ca - b.student.ca);
}

/** Distribution bands on the /20 scale: excellent >= 16, good >= 14, average >= 10, struggling < 10. */
export const BANDS = ['excellent', 'good', 'average', 'struggling'] as const;
export type Band = (typeof BANDS)[number];
export function band(ca: number, max = 20): Band {
  const x = (ca * 20) / (max || 20);
  return x >= 16 ? 'excellent' : x >= 14 ? 'good' : x >= 10 ? 'average' : 'struggling';
}
export function distribution(list: StudentSummary[]): Record<Band, number> {
  const d = { excellent: 0, good: 0, average: 0, struggling: 0 };
  for (const x of list) d[band(x.ca, x.max)]++;
  return d;
}

export function averages(list: StudentSummary[]) {
  const n = list.length || 1;
  const cat = Object.fromEntries(CATEGORIES.map((c) => [c, list.reduce((a, x) => a + x.scores[c], 0) / n])) as Record<Category, number>;
  const rates = list.map((x) => x.attRate).filter((r): r is number => r !== null);
  return {
    ca: list.length ? list.reduce((a, x) => a + x.ca, 0) / n : null,
    att: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null,
    cat
  };
}

/** Attendance rate per school week (weeks start on Sunday), oldest first, last `weeks` weeks with data. */
export function weeklyAttendance(records: Pick<AttendanceRecord, 'status' | 'date'>[], weeks = 8) {
  const m = new Map<string, { ok: number; all: number }>();
  for (const r of records) {
    const d = new Date(r.date + 'T12:00');
    d.setDate(d.getDate() - d.getDay());
    const k = isoDay(d);
    const w = m.get(k) ?? { ok: 0, all: 0 };
    w.all++; if (r.status === 'present' || r.status === 'late') w.ok++;
    m.set(k, w);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-weeks)
    .map(([week, w]) => ({ week, rate: Math.round((w.ok / w.all) * 100), sessions: w.all }));
}

function group<T extends { studentId: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  for (const r of rows) (m.get(r.studentId) ?? m.set(r.studentId, []).get(r.studentId)!).push(r);
  return m;
}
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
