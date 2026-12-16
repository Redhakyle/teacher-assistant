import { describe, it, expect } from 'vitest';
import { bucketMarks, buildCaDetails, type MarkRow, type TermData } from '../src/lib/analytics/analytics';
import { donutArcs, abovePercent, bandStudents, fromTwenty } from '../src/lib/analytics/donut';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import type { AssessmentEvent, AttendanceRecord } from '../src/lib/db/types';

const rows = (marks: (number | null)[]): MarkRow[] => marks.map((m, i) => ({ studentId: 's' + i, mark: m }));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Every sample class: percentages sum to 100 (or all 0 when empty), arcs fill the ring exactly once. */
function check(marks: (number | null)[]) {
  const d = bucketMarks(rows(marks));
  const arcs = donutArcs(d);
  if (d.graded) {
    expect(sum(d.bands.map((b) => b.percent))).toBe(100);
    expect(sum(arcs.map((a) => a.len))).toBeCloseTo(1, 9);
    for (let i = 1; i < arcs.length; i++) expect(arcs[i].start).toBeCloseTo(arcs[i - 1].start + arcs[i - 1].len, 9);
  } else {
    expect(d.bands.every((b) => b.percent === 0)).toBe(true);
    expect(arcs).toEqual([]);
  }
  return { d, arcs, above: abovePercent(d) };
}

describe('donut sample classes', () => {
  it('all red', () => {
    const { d, arcs, above } = check([0, 1, 2.5, 4.99]);
    expect(arcs).toEqual([{ band: 'low', start: 0, len: 1 }]);
    expect(d.bands[0].percent).toBe(100);
    expect(above).toBe(0);
  });
  it('all green (dark green)', () => {
    const { arcs, above } = check([15, 18, 20]);
    expect(arcs.map((a) => a.band)).toEqual(['strong']);
    expect(above).toBe(100);
  });
  it('mixed, 3 students: thirds round to 34/33/33 and still sum to 100', () => {
    const { d, above } = check([3, 12, 17]);
    expect(d.bands.map((b) => b.percent)).toEqual([34, 0, 33, 33]);
    expect(above).toBe(67); // 2 of 3, rounded on its own (legend 33 + 33)
  });
  it('mixed, 7 students', () => {
    const { d } = check([1, 6, 7, 11, 12, 13, 19]);
    expect(d.bands.map((b) => b.count)).toEqual([1, 2, 3, 1]);
  });
  it('marks exactly 5, 10 and 15 go to the upper band; 10 is above average', () => {
    const { d, above } = check([5, 10, 15]);
    expect(d.bands.map((b) => b.count)).toEqual([0, 1, 1, 1]);
    expect(d.above).toBe(2);
    expect(above).toBe(67);
  });
  it('ungraded students are left out of the percentages', () => {
    const { d, arcs } = check([null, 8, null, 16]);
    expect(d.graded).toBe(2);
    expect(d.notGraded).toEqual(['s0', 's2']);
    expect(arcs.map((a) => a.len)).toEqual([0.5, 0.5]);
  });
  it('nobody graded / empty class', () => {
    expect(check([null, null]).above).toBeNull();
    expect(check([]).above).toBeNull();
  });
  it('percentages sum to 100 for every class size 1..40', () => {
    for (let n = 1; n <= 40; n++) check(Array.from({ length: n }, (_, i) => (i * 7.3) % 20.01));
  });
});

describe('bandStudents', () => {
  const byId = new Map([
    ['a', { id: 'a', name: 'Zed', order: 1 }],
    ['b', { id: 'b', name: 'Amel', order: 3 }],
    ['c', { id: 'c', name: 'Badr', order: 2 }],
    ['d', { id: 'd', name: 'Dina' }]
  ]);
  const r: MarkRow[] = [{ studentId: 'a', mark: 11 }, { studentId: 'b', mark: 14 }, { studentId: 'c', mark: 11 }, { studentId: 'd', mark: null }];
  it('list order = pasted order, students without order last', () => {
    expect(bandStudents(['b', 'd', 'a', 'c'], r, byId, 'list').map((s) => s.id)).toEqual(['a', 'c', 'b', 'd']);
  });
  it('by mark = highest first, ties keep list order, ungraded last', () => {
    expect(bandStudents(['d', 'c', 'a', 'b'], r, byId, 'mark').map((s) => s.id)).toEqual(['b', 'a', 'c', 'd']);
  });
  it('unknown ids are skipped', () => {
    expect(bandStudents(['x', 'a'], r, byId, 'list').map((s) => s.id)).toEqual(['a']);
  });
  it('fromTwenty', () => {
    expect(fromTwenty(12, 10)).toBe(6);
    expect(fromTwenty(13.33, 15)).toBe(10);
  });
});

describe('buildCaDetails', () => {
  const roster = [{ id: 's1' }, { id: 's2' }];
  const ev = (studentId: string, category: AssessmentEvent['category'], value: number): AssessmentEvent =>
    ({ id: Math.random().toString(36), createdAt: 0, updatedAt: 0, studentId, classId: 'c', semesterId: 'm', category, value, kind: 'tap', date: '2026-10-01' });
  const empty: TermData = { items: [], entries: [], events: [], records: [], bases: [] };

  it('one detail per category with weight > 0, all not graded without data', () => {
    const det = buildCaDetails(roster, empty, DEFAULT_SETTINGS);
    expect(det.map((d) => d.category)).toEqual(['attendance', 'copybook', 'assignments', 'participation', 'behavior']);
    expect(det.every((d) => d.rows.every((r) => r.mark === null))).toBe(true);
  });
  it('a category with a tap is graded for the whole class, on /20 (start at full)', () => {
    // Default weight 4, maxPenalties 10: one minus = -0.4 of 4 = 18/20.
    const det = buildCaDetails(roster, { ...empty, events: [ev('s1', 'behavior', -1)] }, DEFAULT_SETTINGS);
    const beh = det.find((d) => d.category === 'behavior')!;
    expect(beh.rows.map((r) => r.mark)).toEqual([18, 20]);
    expect(det.find((d) => d.category === 'copybook')!.rows.every((r) => r.mark === null)).toBe(true);
  });
  it('attendance records grade the attendance component', () => {
    const rec: AttendanceRecord = { id: 'att_s2_x', createdAt: 0, updatedAt: 0, studentId: 's2', classId: 'c', semesterId: 'm', date: '2026-10-01', status: 'absent' };
    const att = buildCaDetails(roster, { ...empty, records: [rec] }, DEFAULT_SETTINGS)[0];
    expect(att.category).toBe('attendance');
    expect(att.rows.map((r) => r.mark)).toEqual([20, 18]);
  });
  it('weight 0 leaves the component out; students outside the roster are ignored', () => {
    const s = { ...DEFAULT_SETTINGS, weights: { ...DEFAULT_SETTINGS.weights, copybook: 0 } };
    const det = buildCaDetails(roster, { ...empty, events: [ev('other', 'participation', -1)] }, s);
    expect(det.map((d) => d.category)).not.toContain('copybook');
    expect(det.find((d) => d.category === 'participation')!.rows.every((r) => r.mark === null)).toBe(true);
  });
});
