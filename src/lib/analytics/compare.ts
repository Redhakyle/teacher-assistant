import type { Assessment, CaDetail, Distribution, Summary } from './analytics';
import { selectDistribution, selectSummary } from './analytics';
import { CATEGORIES } from '../db/types';

/**
 * Compare classes (Analytics Phase 3): pure helpers, no DOM, no writes. Tested in tests/analyticsCompare.test.ts.
 *
 * Classes never share assessment ids, so an assessment is matched across classes by a KEY:
 *   'test:1', 'test:2', 'exam:1', 'project:1' = the n-th test / exam / project of that class in the term
 *     (buildAssessments order: by date, then title),
 *   'ca' = Continuous Assessment total, 'ca:<category>' = one CA component.
 * A class without that assessment (only one test, say) shows as "no such assessment", never as 0.
 */
export type CompareKey = string;

/** Key -> assessment for one class (or group) and term. */
export function keyAssessments(assessments: readonly Assessment[], caDetails: readonly CaDetail[] = []): Map<CompareKey, Assessment> {
  const out = new Map<CompareKey, Assessment>();
  const seen: Record<string, number> = {};
  for (const a of assessments) {
    if (a.kind === 'ca') { out.set('ca', a); continue; }
    seen[a.kind] = (seen[a.kind] ?? 0) + 1;
    out.set(`${a.kind}:${seen[a.kind]}`, a);
  }
  for (const d of caDetails) out.set(d.id, d);
  return out;
}

const KIND_RANK: Record<string, number> = { test: 0, exam: 1, project: 2, ca: 3 };
const CA_RANK: readonly string[] = CATEGORIES; // same order as the CA details donuts

/** Sort key for the selector: tests, exams, projects (by number), CA total, then CA components. */
function rank(k: CompareKey): [number, number] {
  if (k === 'ca') return [3, 0];
  if (k.startsWith('ca:')) { const i = CA_RANK.indexOf(k.slice(3)); return [4, i < 0 ? 99 : i]; }
  const [kind, n] = k.split(':');
  return [KIND_RANK[kind] ?? 9, Number(n) || 0];
}

/**
 * Every key that at least one selected class has, in selector order. 'ca' is always there (every class has a
 * CA total, maybe ungraded). Tests 1..n appear when any class has that many tests.
 */
export function compareKeys(maps: readonly ReadonlyMap<CompareKey, Assessment>[]): CompareKey[] {
  const all = new Set<CompareKey>(['ca']);
  for (const m of maps) for (const k of m.keys()) all.add(k);
  return [...all].sort((a, b) => { const [x1, y1] = rank(a), [x2, y2] = rank(b); return x1 - x2 || y1 - y2 || a.localeCompare(b); });
}

/** Remembered key if it still exists, else Test 1, else the first key. */
export function pickKey(saved: CompareKey, keys: readonly CompareKey[]): CompareKey {
  if (keys.includes(saved)) return saved;
  if (keys.includes('test:1')) return 'test:1';
  return keys[0] ?? 'ca';
}

export interface CompareEntry {
  /** Selection id: 'c:<classId>', 'g:<groupId>' or 'p:<privateId>'. */
  id: string;
  name: string;
  /** Students in the roster. */
  total: number;
  /** Null = this class has no such assessment this term. */
  a: Assessment | null;
}

export interface CompareRow extends CompareEntry {
  dist: Distribution | null;
  sum: Summary | null;
}

/** Distribution + summary for each entry (shared caches: the same rows are bucketed once). */
export function compareRows(entries: readonly CompareEntry[]): CompareRow[] {
  return entries.map((e) => ({ ...e, dist: e.a ? selectDistribution(e.a.rows) : null, sum: e.a ? selectSummary(e.a.rows) : null }));
}

export type CompareSort = 'name' | 'average' | 'pass';
export const COMPARE_SORTS: readonly CompareSort[] = ['name', 'average', 'pass'];

/**
 * 'name' = A→Z (accent-insensitive, numeric: "2AS 2" before "2AS 10"), 'average' / 'pass' = highest first.
 * Classes with no value (no marks, no such assessment) always go last, by name. Ties: by name.
 */
export function sortCompare(rows: readonly CompareRow[], by: CompareSort, lang = 'en'): CompareRow[] {
  const coll = new Intl.Collator([lang, 'ar', 'en'], { numeric: true, sensitivity: 'base' });
  const byName = (a: CompareRow, b: CompareRow) => coll.compare(a.name, b.name);
  if (by === 'name') return [...rows].sort(byName);
  const val = (r: CompareRow) => (by === 'average' ? r.sum?.average : r.sum?.passRate) ?? null;
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0) || byName(a, b);
    return y - x || byName(a, b);
  });
}

export interface BarSegment { band: Distribution['bands'][number]['band']; count: number; percent: number; /** Exact width, 0..1 of the bar. */ width: number }

/** Segments of one 100% bar: widths from exact counts, text from the rounded percentages (sum 100). Empty bands skipped. */
export function barSegments(d: Distribution | null): BarSegment[] {
  if (!d || !d.graded) return [];
  return d.bands.filter((b) => b.count).map((b) => ({ band: b.band, count: b.count, percent: b.percent, width: b.count / d.graded }));
}

/** Smallest segment (px) that still gets its "%" text; narrower ones keep it in the tooltip / tap / table. */
export const MIN_LABEL_PX = 34;
export const showSegmentText = (width: number, barPx: number) => width * barPx >= MIN_LABEL_PX;
