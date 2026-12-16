import { describe, it, expect } from 'vitest';
import { BANDS, bandOf, isAboveAverage, bandCss, bandRange } from '../src/lib/analytics/bands';
import {
  toTwenty, largestRemainder, bucketMarks, summarise, buildAssessments, termAverages,
  memoLast, selectDistribution, createClassSelectors, type MarkRow, type TermData
} from '../src/lib/analytics/analytics';
import { parseAnalyticsPrefs } from '../src/lib/analytics/load';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import type { GradedItem, GradeEntry, AssessmentEvent } from '../src/lib/db/types';

const rows = (marks: (number | null)[]): MarkRow[] => marks.map((m, i) => ({ studentId: 's' + i, mark: m }));
const counts = (d: ReturnType<typeof bucketMarks>) => d.bands.map((b) => b.count);

describe('band config', () => {
  it('boundaries: 0, 4.99, 5, 9.99, 10, 14.99, 15, 20', () => {
    expect(bandOf(0)).toBe('low');
    expect(bandOf(4.99)).toBe('low');
    expect(bandOf(5)).toBe('weak');
    expect(bandOf(9.99)).toBe('weak');
    expect(bandOf(10)).toBe('fair');
    expect(bandOf(14.99)).toBe('fair');
    expect(bandOf(15)).toBe('strong');
    expect(bandOf(20)).toBe('strong');
  });
  it('exactly 10 is above average, 9.99 is below', () => {
    expect(isAboveAverage(10)).toBe(true);
    expect(isAboveAverage(9.99)).toBe(false);
  });
  it('four bands covering 0..20 with no gap, each with light+dark colour and a symbol', () => {
    expect(BANDS.map((b) => [b.min, b.max])).toEqual([[0, 5], [5, 10], [10, 15], [15, 20]]);
    for (const b of BANDS) { expect(b.color.light).toMatch(/^#[0-9A-F]{6}$/i); expect(b.color.dark).toMatch(/^#[0-9A-F]{6}$/i); expect(b.symbol).toBeTruthy(); }
    expect(new Set(BANDS.map((b) => b.symbol)).size).toBe(4);
    expect(bandCss()).toContain("--band-low:#C93636");
    expect(bandRange(BANDS[0])).toBe('0 – 4.99');
    expect(bandRange(BANDS[3])).toBe('15 – 20');
  });
});

describe('toTwenty', () => {
  it('keeps /20 marks, converts other scales, rejects invalid', () => {
    expect(toTwenty(12)).toBe(12);
    expect(toTwenty(15, 30)).toBe(10);
    expect(toTwenty(7, 10)).toBe(14);
    expect(toTwenty(1, 3)).toBe(6.666667);
    expect(toTwenty(29.97, 60)).toBe(9.99); // stays below 10: no float drift across a band limit
    expect(toTwenty(null)).toBeNull();
    expect(toTwenty(undefined)).toBeNull();
    expect(toTwenty(-1)).toBeNull();
    expect(toTwenty(21)).toBeNull();
    expect(toTwenty(NaN)).toBeNull();
    expect(toTwenty(5, 0)).toBeNull();
  });
});

describe('largestRemainder', () => {
  it('always sums to exactly 100', () => {
    for (const c of [[1, 1, 1], [1, 2, 3, 4], [7, 0, 0, 0], [3, 3, 3, 1], [13, 9, 11, 7], [1, 0, 0, 2]]) {
      expect(largestRemainder(c).reduce((a, b) => a + b, 0)).toBe(100);
    }
    expect(largestRemainder([1, 1, 1])).toEqual([34, 33, 33]);
    expect(largestRemainder([0, 0, 0, 0])).toEqual([0, 0, 0, 0]);
  });
});

describe('bucketMarks', () => {
  it('counts, percentages, students per band', () => {
    const d = bucketMarks(rows([0, 4.99, 5, 9.99, 10, 14.99, 15, 20]));
    expect(counts(d)).toEqual([2, 2, 2, 2]);
    expect(d.bands.map((b) => b.percent)).toEqual([25, 25, 25, 25]);
    expect(d.bands[0].studentIds).toEqual(['s0', 's1']);
    expect(d.bands[3].studentIds).toEqual(['s6', 's7']);
    expect(d).toMatchObject({ graded: 8, total: 8, below: 4, above: 4, notGraded: [] });
  });
  it('ungraded students are excluded from percentages, never counted as 0', () => {
    const d = bucketMarks(rows([12, null, 3, null]));
    expect(counts(d)).toEqual([1, 0, 1, 0]);
    expect(d.bands.map((b) => b.percent)).toEqual([50, 0, 50, 0]);
    expect(d.notGraded).toEqual(['s1', 's3']);
    expect(d).toMatchObject({ graded: 2, total: 4 });
  });
  it('percentages sum to 100 with awkward counts', () => {
    const d = bucketMarks(rows([1, 6, 6, 11, 11, 11, 16]));
    expect(d.bands.reduce((a, b) => a + b.percent, 0)).toBe(100);
  });
  it('empty class', () => {
    const d = bucketMarks([]);
    expect(counts(d)).toEqual([0, 0, 0, 0]);
    expect(d.bands.map((b) => b.percent)).toEqual([0, 0, 0, 0]);
    expect(d).toMatchObject({ graded: 0, total: 0, notGraded: [] });
  });
  it('all ungraded', () => {
    const d = bucketMarks(rows([null, null, null]));
    expect(d.bands.map((b) => b.percent)).toEqual([0, 0, 0, 0]);
    expect(d).toMatchObject({ graded: 0, total: 3, above: 0, below: 0 });
    expect(d.notGraded).toHaveLength(3);
  });
});

describe('summarise', () => {
  it('average, highest, lowest, pass rate (10 and over), counts', () => {
    expect(summarise(rows([8, 10, 12.5, null]))).toEqual({ average: 10.17, highest: 12.5, lowest: 8, passRate: 66.7, passCount: 2, graded: 3, total: 4 });
  });
  it('empty class and all ungraded', () => {
    expect(summarise([])).toEqual({ average: null, highest: null, lowest: null, passRate: null, passCount: 0, graded: 0, total: 0 });
    expect(summarise(rows([null, null]))).toMatchObject({ average: null, passRate: null, graded: 0, total: 2 });
  });
  it('boundary 9.99 fails, 10 passes', () => {
    expect(summarise(rows([9.99, 10])).passRate).toBe(50);
  });
});

// ---------------------------------------------------------------- class + term model

const base = { createdAt: 1, updatedAt: 1 };
const item = (id: string, p: Partial<GradedItem> = {}): GradedItem => ({ ...base, id, classId: 'c', semesterId: 's', type: 'test', title: id, date: '2026-10-01', ...p });
const entry = (itemId: string, studentId: string, mark?: number, absent = false): GradeEntry => ({ ...base, id: `grade_${itemId}_${studentId}`, itemId, studentId, mark, absent });
const empty: TermData = { items: [], entries: [], events: [], records: [], bases: [] };
const roster = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('buildAssessments', () => {
  it('normalises other scales, absent and missing = not graded, CA without data = not graded', () => {
    const d: TermData = { ...empty,
      items: [item('t1'), item('x1', { type: 'exam', max: 40, date: '2026-09-01' }), item('gone', { deleted: 1 })],
      entries: [entry('t1', 'a', 12), entry('t1', 'b', undefined, true), entry('x1', 'a', 30), entry('x1', 'b', 19.98)]
    };
    const as = buildAssessments(roster, d, DEFAULT_SETTINGS);
    expect(as.map((a) => a.id)).toEqual(['t1', 'x1', 'ca']);
    expect(as[0].rows.map((r) => r.mark)).toEqual([12, null, null]);
    expect(as[1]).toMatchObject({ normalised: true, max: 40 });
    expect(as[1].rows.map((r) => r.mark)).toEqual([15, 9.99, null]);
    expect(as[2].rows.every((r) => r.mark === null)).toBe(true);
  });
  it('CA counts once the class has CA data (start at full for the others)', () => {
    const ev: AssessmentEvent = { ...base, id: 'e', studentId: 'a', classId: 'c', semesterId: 's', category: 'behavior', value: -1, kind: 'tap', date: '2026-10-01' };
    const ca = buildAssessments(roster, { ...empty, events: [ev] }, DEFAULT_SETTINGS).find((a) => a.id === 'ca')!;
    expect(ca.rows.map((r) => r.mark)).toEqual([19.6, 20, 20]);
  });
  it('term averages over tests/exams/projects only, ungraded students stay null', () => {
    const d: TermData = { ...empty, items: [item('t1'), item('t2', { max: 10 })], entries: [entry('t1', 'a', 10), entry('t2', 'a', 8), entry('t1', 'b', 9)] };
    expect(termAverages(buildAssessments(roster, d, DEFAULT_SETTINGS)).map((r) => r.mark)).toEqual([13, 9, null]);
  });
});

describe('memoised selectors', () => {
  it('memoLast returns the same object for the same inputs', () => {
    let calls = 0;
    const f = memoLast((a: number[]) => { calls++; return a.length; });
    const arr = [1, 2];
    f(arr); f(arr); expect(calls).toBe(1);
    f([1, 2]); expect(calls).toBe(2);
  });
  it('selectDistribution caches per rows array', () => {
    const r = rows([1, 2]);
    expect(selectDistribution(r)).toBe(selectDistribution(r));
  });
  it('40 students x 15 assessments x 15 classes stays fast', () => {
    const items = Array.from({ length: 15 }, (_, i) => item('i' + i, { max: i % 3 ? 20 : 40 }));
    const st = Array.from({ length: 40 }, (_, i) => ({ id: 'st' + i }));
    const entries = items.flatMap((it) => st.map((s, j) => entry(it.id, s.id, (j * 7) % (it.max ?? 20))));
    const t0 = performance.now();
    for (let c = 0; c < 15; c++) {
      const sel = createClassSelectors();
      const as = sel.assessments(st, { ...empty, items, entries }, DEFAULT_SETTINGS);
      for (const a of as) { selectDistribution(a.rows); }
      selectDistribution(sel.termAverages(as));
    }
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('device prefs', () => {
  it('parses safely', () => {
    expect(parseAnalyticsPrefs(null)).toMatchObject({ sel: '', term: 0 });
    expect(parseAnalyticsPrefs('{"sel":"c:abc","term":2}')).toMatchObject({ sel: 'c:abc', term: 2 });
    expect(parseAnalyticsPrefs('{"sel":"zzz","term":9}')).toMatchObject({ sel: '', term: 0 });
    expect(parseAnalyticsPrefs('not json')).toMatchObject({ sel: '', term: 0 });
  });
});
