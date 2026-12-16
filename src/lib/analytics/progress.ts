import type { Assessment, Distribution, Summary } from './analytics';
import { selectDistribution, selectSummary } from './analytics';
import { PASS_MARK } from './bands';

/**
 * Progress view + at-risk list (Analytics Phase 4): pure helpers, no DOM, no writes.
 * Tested in tests/analyticsProgress.test.ts.
 */

/** One column of the progress chart: an assessment of the term, or one term for a chosen assessment key. */
export interface ProgressCol {
  id: string;
  label: string;
  sub: string;
  /** Null = no such assessment (another term without "Exam 1", say). Shown as a gap, never as 0. */
  a: Assessment | null;
}

export interface ProgressPoint extends ProgressCol {
  dist: Distribution | null;
  sum: Summary | null;
  /** Class average (/20) or null when nobody has a mark (a gap in the line). */
  avg: number | null;
}

/** Distribution + summary per column (shared caches with the donuts / compare view). */
export function progressPoints(cols: readonly ProgressCol[]): ProgressPoint[] {
  return cols.map((c) => {
    const dist = c.a ? selectDistribution(c.a.rows) : null;
    const sum = c.a ? selectSummary(c.a.rows) : null;
    return { ...c, dist, sum, avg: sum?.average ?? null };
  });
}

/**
 * The average line split into runs of consecutive columns that have a value: a column without marks
 * breaks the line (a gap), it is never drawn as 0. A run of one column is a lone dot.
 */
export function lineRuns(values: readonly (number | null)[]): { i: number; v: number }[][] {
  const runs: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) { if (cur.length) runs.push(cur); cur = []; return; }
    cur.push({ i, v });
  });
  if (cur.length) runs.push(cur);
  return runs;
}

/** Horizontal position of column i (0..1 of the plot width), mirrored in RTL (first column on the right). */
export const colX = (i: number, n: number, rtl = false) => {
  const x = n > 0 ? (i + 0.5) / n : 0.5;
  return rtl ? 1 - x : x;
};

/** Smallest segment (px tall) that still shows its "%" inside the progress bar. */
export const MIN_SEG_TEXT_PX = 18;

// ---------------------------------------------------------------- at risk

export interface RiskMark { id: string; mark: number | null; low: boolean }
export interface RiskStudent {
  studentId: string;
  /** Assessments with a mark under 10. */
  lowCount: number;
  /** Mean of the student's graded marks (/20) across those assessments, for sorting. */
  average: number | null;
  /** Every assessment in order (null mark = not graded). */
  marks: RiskMark[];
}

/**
 * Students under 10 (/20) in at least `min` (default 2) assessments of the same term.
 * Assessments = tests, exams, projects and the CA total (CA components are not counted, they are parts of
 * the CA total). Not graded never counts as under 10. Order: most low marks first, then lowest average,
 * then class-list order (the roster order of the rows).
 */
export function atRisk(assessments: readonly Assessment[], min = 2): RiskStudent[] {
  const first = assessments[0]?.rows ?? [];
  const out: (RiskStudent & { pos: number })[] = [];
  first.forEach((r, pos) => {
    let low = 0, sum = 0, n = 0;
    const marks = assessments.map((a) => {
      const m = a.rows[pos]?.mark ?? null;
      const isLow = m !== null && m < PASS_MARK;
      if (isLow) low++;
      if (m !== null) { sum += m; n++; }
      return { id: a.id, mark: m, low: isLow };
    });
    if (low >= min) out.push({ studentId: r.studentId, lowCount: low, average: n ? Math.round((sum / n) * 100) / 100 : null, marks, pos });
  });
  out.sort((a, b) => b.lowCount - a.lowCount || (a.average ?? 99) - (b.average ?? 99) || a.pos - b.pos);
  return out.map(({ pos: _pos, ...rest }) => rest);
}
