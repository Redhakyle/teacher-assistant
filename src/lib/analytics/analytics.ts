import { BANDS, SCALE, PASS_MARK, bandOf, type BandId } from './bands';
import type { GradedItem, GradeEntry, AssessmentEvent, AttendanceRecord, CaBase } from '../db/types';
import type { AppSettings } from '../domain/settings';
import { caResult, caMaxOf } from '../domain/results';
import { itemMax } from '../domain/grades';
import { categoryScore, tallyWithAttendance } from '../domain/scoring';
import { CATEGORIES, type Category } from '../db/types';

/**
 * Analytics data layer: pure functions only (no Dexie, no UI, no writes). Display only.
 *
 * A "row" is one student's mark on one assessment, already on /20, or `null` = not graded
 * (absent, no mark typed, or invalid). Not graded is NEVER treated as 0: it is left out of every
 * percentage and average and counted on its own.
 */
export interface MarkRow { studentId: string; mark: number | null }

/** Kill float noise (9.999999999 -> 10) without moving a real mark across a band limit. */
const clean = (x: number) => Math.round(x * 1e6) / 1e6;
const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Normalise a raw mark to /20. `max` = the assessment's highest mark (20 when missing).
 * Returns null for anything that is not a usable mark (null, NaN, negative, above max, bad max).
 */
export function toTwenty(mark: number | null | undefined, max = SCALE): number | null {
  if (typeof mark !== 'number' || !Number.isFinite(mark) || !(max > 0) || mark < 0 || mark > max) return null;
  return max === SCALE ? mark : clean((mark * SCALE) / max);
}

/**
 * Whole-number percentages of `counts` that add up to exactly 100 (largest-remainder / Hamilton method).
 * Ties in the remainder go to the earlier entry, so the result is stable. All zero -> all 0.
 */
export function largestRemainder(counts: readonly number[], total = 100): number[] {
  const sum = counts.reduce((a, b) => a + b, 0);
  if (sum <= 0) return counts.map(() => 0);
  const exact = counts.map((c) => (c * total) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length].i]++;
  return out;
}

export interface BandBucket { band: BandId; count: number; percent: number; studentIds: string[] }
export interface Distribution {
  bands: BandBucket[];
  /** Students with a mark. Percentages are out of this. */
  graded: number;
  /** Students without a mark (absent / missing), listed apart, never counted as 0. */
  notGraded: string[];
  total: number;
  /** Graded students under 10 / at 10 or more. */
  below: number; above: number;
}

/** Split marks (/20) into the four bands: counts, percentages (sum exactly 100), students per band. */
export function bucketMarks(rows: readonly MarkRow[]): Distribution {
  const ids = new Map<BandId, string[]>(BANDS.map((b) => [b.id, []]));
  const notGraded: string[] = [];
  let above = 0;
  for (const r of rows) {
    if (r.mark === null || !Number.isFinite(r.mark)) { notGraded.push(r.studentId); continue; }
    ids.get(bandOf(r.mark))!.push(r.studentId);
    if (r.mark >= PASS_MARK) above++;
  }
  const counts = BANDS.map((b) => ids.get(b.id)!.length);
  const pct = largestRemainder(counts);
  const graded = rows.length - notGraded.length;
  return {
    bands: BANDS.map((b, i) => ({ band: b.id, count: counts[i], percent: pct[i], studentIds: ids.get(b.id)! })),
    graded, notGraded, total: rows.length, below: graded - above, above
  };
}

export interface Summary {
  average: number | null; highest: number | null; lowest: number | null;
  /** % of graded students at 10 or more (1 decimal); null when nobody is graded. */
  passRate: number | null;
  passCount: number; graded: number; total: number;
}

/** Class average, highest, lowest, pass rate, graded count and total (ungraded left out). */
export function summarise(rows: readonly MarkRow[]): Summary {
  let sum = 0, n = 0, pass = 0, hi = -Infinity, lo = Infinity;
  for (const r of rows) {
    if (r.mark === null || !Number.isFinite(r.mark)) continue;
    n++; sum += r.mark;
    if (r.mark >= PASS_MARK) pass++;
    if (r.mark > hi) hi = r.mark;
    if (r.mark < lo) lo = r.mark;
  }
  if (!n) return { average: null, highest: null, lowest: null, passRate: null, passCount: 0, graded: 0, total: rows.length };
  return {
    average: round2(sum / n), highest: round2(hi), lowest: round2(lo),
    passRate: Math.round((pass / n) * 1000) / 10, passCount: pass, graded: n, total: rows.length
  };
}

// ---------------------------------------------------------------- one class, one term

export type AssessmentKind = GradedItem['type'] | 'ca';
export interface Assessment {
  /** gradedItem id, or 'ca'. */
  id: string;
  kind: AssessmentKind;
  title: string;
  date: string;
  /** Original maximum. */
  max: number;
  /** true when `max` is not 20 and marks were converted to /20. */
  normalised: boolean;
  /** One row per roster student, in roster order, marks on /20. */
  rows: MarkRow[];
}

export type Scoring = Pick<AppSettings, 'weights' | 'maxPenalties' | 'rounding' | 'attendanceValues'>;
export interface TermData {
  items: GradedItem[]; entries: GradeEntry[];
  events: AssessmentEvent[]; records: AttendanceRecord[]; bases: CaBase[];
}

const KIND_ORDER: Record<AssessmentKind, number> = { test: 0, exam: 1, project: 2, ca: 3 };

/**
 * Every assessment of a class for one term, marks on /20, one row per roster student.
 * Tests / exams / projects: absent or empty = not graded.
 * Continuous Assessment: the same score as the Results overview (`caResult`: base, or start-at-full).
 * Because start-at-full gives every student 20 before anything is recorded, CA counts as graded only
 * once the class has some CA data this term (a tap, an attendance record or a base); otherwise
 * everyone is "not graded" instead of a misleading 20.
 */
export function buildAssessments(roster: readonly { id: string }[], d: TermData, s: Scoring): Assessment[] {
  const byKey = new Map<string, GradeEntry>();
  for (const e of d.entries) if (!e.deleted) byKey.set(`${e.itemId}|${e.studentId}`, e);
  const out: Assessment[] = d.items
    .filter((i) => !i.deleted)
    .map((item) => {
      const max = itemMax(item);
      return {
        id: item.id, kind: item.type, title: item.title, date: item.date, max, normalised: max !== SCALE,
        rows: roster.map((st) => {
          const e = byKey.get(`${item.id}|${st.id}`);
          return { studentId: st.id, mark: e && !e.absent ? toTwenty(e.mark, max) : null };
        })
      };
    })
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  const ids = new Set(roster.map((r) => r.id));
  const events = d.events.filter((e) => !e.deleted && ids.has(e.studentId));
  const records = d.records.filter((r) => !r.deleted && ids.has(r.studentId));
  const bases = d.bases.filter((b) => !b.deleted && ids.has(b.studentId));
  const caMax = caMaxOf(s);
  const hasCa = events.length > 0 || records.length > 0 || bases.length > 0;
  const ev = group(events), rec = group(records), base = new Map(bases.map((b) => [b.studentId, b]));
  out.push({
    id: 'ca', kind: 'ca', title: '', date: '', max: caMax, normalised: caMax !== SCALE,
    rows: roster.map((st) => ({
      studentId: st.id,
      mark: hasCa ? toTwenty(caResult(base.get(st.id), ev.get(st.id) ?? [], rec.get(st.id) ?? [], s).value, caMax) : null
    }))
  });
  return out;
}

function group<T extends { studentId: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  for (const r of rows) (m.get(r.studentId) ?? m.set(r.studentId, []).get(r.studentId)!).push(r);
  return m;
}

/**
 * Each student's term average (/20) over the tests, exams and projects they have a mark in.
 * CA is left out on purpose: the app keeps tests/exams separate from CA and never mixes them.
 * A student with no mark at all = not graded.
 */
export function termAverages(assessments: readonly Assessment[]): MarkRow[] {
  const graded = assessments.filter((a) => a.kind !== 'ca');
  const first = assessments[0]?.rows ?? [];
  return first.map((r, i) => {
    let sum = 0, n = 0;
    for (const a of graded) { const m = a.rows[i]?.mark; if (m !== null && m !== undefined) { sum += m; n++; } }
    return { studentId: r.studentId, mark: n ? clean(sum / n) : null };
  });
}

/** One CA component (attendance, participation, …) as an assessment: id `ca:<category>`, marks on /20. */
export interface CaDetail extends Assessment { category: Category }

/**
 * Continuous Assessment split into its five components, one "assessment" each, marks on /20.
 * Each component uses the same start-at-full formula as the CA total (`categoryScore`: weight + net·step,
 * clamped to 0..weight), converted to /20. A component counts as graded only once the class has data for
 * it this term (a tap in that category; for attendance also an attendance record), for the same reason as
 * the CA total. Pasted/typed CA bases are a single total and cannot be split, so they are not used here.
 * Components with weight 0 are left out.
 */
export function buildCaDetails(roster: readonly { id: string }[], d: TermData, s: Scoring): CaDetail[] {
  const ids = new Set(roster.map((r) => r.id));
  const events = d.events.filter((e) => !e.deleted && ids.has(e.studentId));
  const records = d.records.filter((r) => !r.deleted && ids.has(r.studentId));
  const ev = group(events), rec = group(records);
  const tallies = new Map(roster.map((st) => [st.id, tallyWithAttendance(ev.get(st.id) ?? [], rec.get(st.id) ?? [], s.attendanceValues)]));
  return CATEGORIES.filter((c) => s.weights[c] > 0).map((c) => {
    const w = s.weights[c];
    const has = events.some((e) => e.category === c) || (c === 'attendance' && records.length > 0);
    return {
      id: 'ca:' + c, kind: 'ca' as const, category: c, title: '', date: '', max: w, normalised: w !== SCALE,
      rows: roster.map((st) => ({
        studentId: st.id,
        mark: has ? toTwenty(categoryScore(tallies.get(st.id)![c].net, w, s.maxPenalties[c]), w) : null
      }))
    };
  });
}

// ---------------------------------------------------------------- memoised selectors

/**
 * Remember the last result: same arguments (by identity) -> same object, no recompute.
 * Svelte stores hand out the same array until the data changes, so this is cheap and correct.
 */
export function memoLast<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  let last: A | null = null, res: R;
  return (...a: A) => {
    if (last && last.length === a.length && last.every((x, i) => x === a[i])) return res;
    res = fn(...a); last = a;
    return res;
  };
}

/** Cache keyed on an object (a rows array): many classes / assessments at once (compare view). */
export function memoWeak<K extends object, R>(fn: (k: K) => R): (k: K) => R {
  const cache = new WeakMap<K, R>();
  return (k: K) => {
    let r = cache.get(k);
    if (r === undefined) { r = fn(k); cache.set(k, r); }
    return r;
  };
}

/** Shared caches: the same rows array is bucketed / summarised once, whoever asks. */
export const selectDistribution = memoWeak((rows: MarkRow[]) => bucketMarks(rows));
export const selectSummary = memoWeak((rows: MarkRow[]) => summarise(rows));

/** Per page (or per class in a compare view): assessments + term averages, recomputed only on change. */
export function createClassSelectors() {
  const assessments = memoLast(buildAssessments);
  const averages = memoLast(termAverages);
  return {
    assessments,
    caDetails: memoLast(buildCaDetails),
    termAverages: (a: Assessment[]) => averages(a),
    /** Assessments whose marks were converted to /20 (shown to the teacher). */
    normalised: memoLast((a: Assessment[]) => a.filter((x) => x.normalised))
  };
}
