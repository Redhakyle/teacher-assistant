import { describe, it, expect } from 'vitest';
import { buildAssessments, buildCaDetails, createClassSelectors, selectDistribution, selectSummary, type TermData } from '../src/lib/analytics/analytics';
import { keyAssessments, compareKeys, compareRows, barSegments } from '../src/lib/analytics/compare';
import { progressPoints, lineRuns, colX, atRisk, type ProgressCol } from '../src/lib/analytics/progress';
import { parseAnalyticsPrefs } from '../src/lib/analytics/load';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import type { GradedItem, GradeEntry, AssessmentEvent } from '../src/lib/db/types';

const base = { createdAt: 0, updatedAt: 0 };
const item = (id: string, type: GradedItem['type'], date: string, classId = 'c'): GradedItem =>
  ({ ...base, id, classId, semesterId: 's', type, title: '', date }) as GradedItem;
const entry = (itemId: string, studentId: string, mark?: number, absent = false): GradeEntry =>
  ({ ...base, id: `g_${itemId}_${studentId}`, itemId, studentId, mark, absent }) as GradeEntry;
const term = (items: GradedItem[], entries: GradeEntry[], events: AssessmentEvent[] = []): TermData => ({ items, entries, events, records: [], bases: [] });
const roster = (n: number, p = 's') => Array.from({ length: n }, (_, i) => ({ id: p + i }));

/** A class with tests/exam marks given per student: marks[item][student]. */
function klass(marks: (number | null)[][], kinds: GradedItem['type'][] = ['test', 'test', 'exam']) {
  const r = roster(marks[0].length);
  const items = marks.map((_, k) => item('i' + k, kinds[k] ?? 'test', `2026-10-0${k + 1}`));
  const entries = marks.flatMap((col, k) => col.map((m, i) => entry('i' + k, r[i].id, m ?? undefined, m === null)));
  return buildAssessments(r, term(items, entries), DEFAULT_SETTINGS);
}

describe('progress columns', () => {
  it('a column without marks is a gap (null average), never 0', () => {
    const as = klass([[12, 8], [null, null], [15, 5]]);
    const cols: ProgressCol[] = as.map((a) => ({ id: a.id, label: a.id, sub: '', a }));
    const pts = progressPoints(cols);
    expect(pts.map((p) => p.avg)).toEqual([10, null, 10, null]); // CA has no data -> null too
    expect(pts[1].dist!.graded).toBe(0);
    expect(barSegments(pts[1].dist)).toEqual([]);
    for (const p of [pts[0], pts[2]]) expect(barSegments(p.dist).reduce((s, x) => s + x.percent, 0)).toBe(100);
  });
  it('missing assessment (other term) -> no dist, no average', () => {
    const pts = progressPoints([{ id: 't1', label: 'T1', sub: '', a: null }]);
    expect(pts[0]).toMatchObject({ dist: null, sum: null, avg: null });
  });
  it('line breaks at gaps', () => {
    expect(lineRuns([10, 12, null, 8, null, null, 14, 15])).toEqual([
      [{ i: 0, v: 10 }, { i: 1, v: 12 }], [{ i: 3, v: 8 }], [{ i: 6, v: 14 }, { i: 7, v: 15 }]
    ]);
    expect(lineRuns([null, null])).toEqual([]);
    expect(lineRuns([])).toEqual([]);
  });
  it('column x mirrors in RTL', () => {
    expect(colX(0, 4)).toBe(0.125);
    expect(colX(0, 4, true)).toBe(0.875);
    expect(colX(3, 4, true)).toBe(0.125);
    expect(colX(0, 1)).toBe(0.5);
  });
  it('across terms: the same key in each term, a term without it is null', () => {
    const t1 = keyAssessments(klass([[10, 10]], ['exam']));
    const t2 = keyAssessments(klass([[12, 14]], ['test']));
    const keys = compareKeys([t1, t2]);
    expect(keys).toEqual(['test:1', 'exam:1', 'ca']);
    expect([t1, t2].map((m) => m.get('exam:1') ?? null).map((a) => a?.kind ?? null)).toEqual(['exam', null]);
  });
});

describe('at risk', () => {
  it('under 10 in two or more assessments; not graded never counts', () => {
    // students:      s0   s1   s2    s3   s4
    const as = klass([[8,   12,  9.99, 10,  null],
                      [4,   7,   10,   3,   null],
                      [15,  6,   5,    10,  2]]);
    const r = atRisk(as);
    expect(r.map((x) => x.studentId)).toEqual(['s1', 's2', 's0']); // s3: one low; s4: one low (two absent)
    expect(r[0].lowCount).toBe(2);
    expect(r.find((x) => x.studentId === 's0')!.marks.filter((m) => m.low).map((m) => m.mark)).toEqual([8, 4]);
  });
  it('sorted by number of low marks, then lowest average, then list order', () => {
    const as = klass([[1, 9, 9, 9], [1, 9, 9, 9], [1, 9, 9, 15]]);
    expect(atRisk(as).map((x) => x.studentId)).toEqual(['s0', 's1', 's2', 's3']);
    expect(atRisk(as).map((x) => x.lowCount)).toEqual([3, 3, 3, 2]);
  });
  it('exactly 10 is not at risk; empty class -> empty list', () => {
    expect(atRisk(klass([[10], [10]]))).toEqual([]);
    expect(atRisk([])).toEqual([]);
  });
});

describe('prefs', () => {
  it('progress mode and choices are kept; bad ones dropped', () => {
    expect(parseAnalyticsPrefs(JSON.stringify({ mode: 'progress', progScope: 'terms', progKey: 'exam:1' }))).toMatchObject({ mode: 'progress', progScope: 'terms', progKey: 'exam:1' });
    expect(parseAnalyticsPrefs(JSON.stringify({ progScope: 'x', progKey: 'ca:behavior' }))).toMatchObject({ progScope: 'term', progKey: '' });
  });
});

describe('performance: 15 classes x 40 students', () => {
  it('builds every chart, compare row, progress point and at-risk list quickly', () => {
    const classes = Array.from({ length: 15 }, (_, c) => {
      const r = roster(40, `c${c}s`);
      const items = Array.from({ length: 6 }, (_, k) => item(`c${c}i${k}`, k === 5 ? 'exam' : 'test', `2026-10-${10 + k}`, 'c' + c));
      const entries = items.flatMap((it, k) => r.map((st, i) => entry(it.id, st.id, (i * 7 + k * 3 + c) % 21)));
      const events = r.flatMap((st, i) => Array.from({ length: 4 }, (_, j) => ({ ...base, id: `e${c}_${i}_${j}`, classId: 'c' + c, semesterId: 's', studentId: st.id, category: (['participation', 'behavior', 'copybook', 'assignments'] as const)[j], value: (i + j) % 3 === 0 ? 1 : -1, date: '2026-10-10' }) as unknown as AssessmentEvent));
      return { r, d: term(items, entries, events) };
    });
    const t0 = performance.now();
    const built = classes.map(({ r, d }) => {
      const s = createClassSelectors();
      const as = s.assessments(r, d, DEFAULT_SETTINGS);
      const det = s.caDetails(r, d, DEFAULT_SETTINGS);
      for (const a of [...as, ...det]) { selectDistribution(a.rows); selectSummary(a.rows); }
      s.termAverages(as);
      progressPoints(as.map((a) => ({ id: a.id, label: '', sub: '', a })));
      atRisk(as);
      return keyAssessments(as, det);
    });
    const keys = compareKeys(built);
    for (const k of keys) compareRows(built.map((m, i) => ({ id: 'c' + i, name: 'C' + i, total: 40, a: m.get(k) ?? null })));
    const ms = performance.now() - t0;
    expect(keys.length).toBeGreaterThan(6);
    // Generous ceiling for slow CI; typically a few tens of ms.
    expect(ms).toBeLessThan(1000);
    console.log(`analytics 15x40: ${ms.toFixed(1)} ms`);
  });
});
