import { describe, it, expect } from 'vitest';
import { buildAssessments, buildCaDetails, type TermData } from '../src/lib/analytics/analytics';
import { keyAssessments, compareKeys, pickKey, compareRows, sortCompare, barSegments, showSegmentText, type CompareEntry } from '../src/lib/analytics/compare';
import { parseAnalyticsPrefs } from '../src/lib/analytics/load';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import type { GradedItem, GradeEntry } from '../src/lib/db/types';

const base = { createdAt: 0, updatedAt: 0 };
const item = (id: string, type: GradedItem['type'], date: string, max?: number): GradedItem =>
  ({ ...base, id, classId: 'c', semesterId: 's', type, title: '', date, ...(max ? { max } : {}) }) as GradedItem;
const entry = (itemId: string, studentId: string, mark?: number, absent = false): GradeEntry =>
  ({ ...base, id: `g_${itemId}_${studentId}`, itemId, studentId, mark, absent }) as GradeEntry;
const term = (items: GradedItem[], entries: GradeEntry[]): TermData => ({ items, entries, events: [], records: [], bases: [] });
const roster = (n: number, p = 's') => Array.from({ length: n }, (_, i) => ({ id: p + i }));

/** One class entry with `marks` on a single test (null = absent). */
function cls(id: string, name: string, marks: (number | null)[]): CompareEntry {
  const r = roster(marks.length, id);
  const it = item('t_' + id, 'test', '2026-10-01');
  const es = marks.map((m, i) => entry(it.id, r[i].id, m ?? undefined, m === null));
  const map = keyAssessments(buildAssessments(r, term([it], es), DEFAULT_SETTINGS));
  return { id: 'c:' + id, name, total: r.length, a: map.get('test:1') ?? null };
}

describe('keys across classes', () => {
  it('numbers tests / exams by date and adds CA + CA parts', () => {
    const r = roster(2);
    const d = term([item('b', 'test', '2026-11-02'), item('a', 'test', '2026-10-01'), item('e', 'exam', '2026-12-01')], []);
    const m = keyAssessments(buildAssessments(r, d, DEFAULT_SETTINGS), buildCaDetails(r, d, DEFAULT_SETTINGS));
    expect(m.get('test:1')!.id).toBe('a');
    expect(m.get('test:2')!.id).toBe('b');
    expect(m.get('exam:1')!.id).toBe('e');
    expect(m.has('ca')).toBe(true);
    expect(m.has('ca:attendance')).toBe(true);
  });
  it('union in selector order; Test 2 only when some class has it', () => {
    const one = new Map([['test:1', {} as never], ['ca', {} as never]]);
    const two = new Map([['test:1', {} as never], ['test:2', {} as never], ['exam:1', {} as never], ['ca:behavior', {} as never], ['ca:attendance', {} as never]]);
    expect(compareKeys([one, two])).toEqual(['test:1', 'test:2', 'exam:1', 'ca', 'ca:attendance', 'ca:behavior']);
    expect(compareKeys([])).toEqual(['ca']);
  });
  it('pickKey keeps a remembered key, else Test 1, else first', () => {
    expect(pickKey('exam:1', ['test:1', 'exam:1', 'ca'])).toBe('exam:1');
    expect(pickKey('test:2', ['test:1', 'ca'])).toBe('test:1');
    expect(pickKey('', ['ca', 'ca:behavior'])).toBe('ca');
  });
});

describe('compare rows', () => {
  it('2 classes: stats per class, missing assessment = null (never 0)', () => {
    const a = cls('a', '2AS 1', [4, 8, 12, 16]);
    const none: CompareEntry = { id: 'c:b', name: '2AS 2', total: 3, a: null };
    const [ra, rb] = compareRows([a, none]);
    expect(ra.sum!.average).toBe(10);
    expect(ra.sum!.passRate).toBe(50);
    expect(ra.dist!.bands.map((b) => b.percent)).toEqual([25, 25, 25, 25]);
    expect(rb.dist).toBeNull();
    expect(barSegments(rb.dist)).toEqual([]);
  });
  it('class with all students ungraded: no segments, average and pass rate empty', () => {
    const [r] = compareRows([cls('u', 'U', [null, null, null])]);
    expect(r.sum!.graded).toBe(0);
    expect(r.sum!.average).toBeNull();
    expect(r.dist!.notGraded).toHaveLength(3);
    expect(barSegments(r.dist)).toEqual([]);
  });
  it('class with no students: graded 0 of 0', () => {
    const [r] = compareRows([cls('z', 'Z', [])]);
    expect(r.total).toBe(0);
    expect(r.sum!.graded).toBe(0);
  });
  it('segments use exact widths, labels sum to 100, empty bands skipped', () => {
    const [r] = compareRows([cls('x', 'X', [2, 12, 13])]);
    const s = barSegments(r.dist);
    expect(s.map((x) => x.band)).toEqual(['low', 'fair']);
    expect(s[0].width).toBeCloseTo(1 / 3);
    expect(s.reduce((a, x) => a + x.percent, 0)).toBe(100);
    expect(showSegmentText(s[0].width, 60)).toBe(false);
    expect(showSegmentText(s[0].width, 300)).toBe(true);
  });
  it('sorts by name (numeric), average and pass rate; empty classes last', () => {
    const rows = compareRows([
      cls('a', '2AS 10', [10, 10]), cls('b', '2AS 2', [18, 4]), cls('c', '2AS 3', [null]),
      { id: 'c:d', name: '1AS 1', total: 5, a: null }
    ]);
    expect(sortCompare(rows, 'name').map((r) => r.name)).toEqual(['1AS 1', '2AS 2', '2AS 3', '2AS 10']);
    expect(sortCompare(rows, 'average').map((r) => r.name)).toEqual(['2AS 2', '2AS 10', '1AS 1', '2AS 3']);
    expect(sortCompare(rows, 'pass').map((r) => r.name)).toEqual(['2AS 10', '2AS 2', '1AS 1', '2AS 3']);
  });
  it('15 classes: every bar adds up to 100', () => {
    const many = Array.from({ length: 15 }, (_, k) => cls('k' + k, 'C' + k, Array.from({ length: 7 + k }, (_, i) => ((i * 7 + k * 3) % 21))));
    const rows = compareRows(many);
    expect(rows).toHaveLength(15);
    for (const r of rows) expect(barSegments(r.dist).reduce((a, s) => a + s.percent, 0)).toBe(100);
    expect(sortCompare(rows, 'average')).toHaveLength(15);
  });
});

describe('compare prefs (device only)', () => {
  it('old prefs load with compare defaults', () => {
    expect(parseAnalyticsPrefs('{"sel":"c:abc","term":2}')).toEqual({ sel: 'c:abc', term: 2, mode: 'single', cmp: [], cmpKey: '', cmpSort: 'name', progScope: 'term', progKey: '' });
  });
  it('keeps valid compare choices, drops bad ones', () => {
    const p = parseAnalyticsPrefs(JSON.stringify({ mode: 'compare', cmp: ['c:a', 'g:b', 'p:c', 'x:y', 3, 'c:a'], cmpKey: 'ca:behavior', cmpSort: 'pass' }));
    expect(p).toMatchObject({ mode: 'compare', cmp: ['c:a', 'g:b', 'p:c'], cmpKey: 'ca:behavior', cmpSort: 'pass' });
    expect(parseAnalyticsPrefs(JSON.stringify({ mode: 'x', cmpKey: 'drop table', cmpSort: 'zzz' }))).toMatchObject({ mode: 'single', cmpKey: '', cmpSort: 'name', progScope: 'term', progKey: '' });
  });
});
