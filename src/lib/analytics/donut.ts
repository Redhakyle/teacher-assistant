import type { BandId } from './bands';
import type { Distribution, MarkRow } from './analytics';

/**
 * Pure helpers for the donut charts and the band student list (no DOM, tested in tests/analyticsDonut.test.ts).
 */

export interface Arc { band: BandId; /** Start, as a fraction of the ring (0..1). */ start: number; /** Length, fraction of the ring. */ len: number }

/**
 * Ring slices from exact counts (not the rounded percentages), in band order, empty bands skipped.
 * Nobody graded -> no arcs (the chart shows its empty state).
 */
export function donutArcs(d: Distribution): Arc[] {
  if (!d.graded) return [];
  let at = 0;
  const out: Arc[] = [];
  for (const b of d.bands) {
    if (!b.count) continue;
    const len = b.count / d.graded;
    out.push({ band: b.band, start: at, len });
    at += len;
  }
  return out;
}

/**
 * "Above average" share (mark 10 or more) in whole percent of the graded students, rounded on its own
 * (2 of 3 = 67%), so it can differ by 1 from adding the rounded legend slices. Null when nobody is graded.
 */
export function abovePercent(d: Distribution): number | null {
  return d.graded ? Math.round((d.above / d.graded) * 100) : null;
}

export type ListSort = 'list' | 'mark';
export interface ListedStudent { id: string; name: string; photo?: string; order?: number; mark: number | null }

/**
 * Students of one band (or the not-graded list) for the side panel / bottom sheet.
 * 'list' = the class's pasted order (`order`, then name); 'mark' = highest mark first, ties in list order.
 */
export function bandStudents(
  ids: readonly string[], rows: readonly MarkRow[],
  byId: ReadonlyMap<string, { id: string; name: string; photo?: string; order?: number }>,
  sort: ListSort
): ListedStudent[] {
  const mark = new Map(rows.map((r) => [r.studentId, r.mark]));
  const out: ListedStudent[] = [];
  for (const id of ids) {
    const s = byId.get(id);
    if (s) out.push({ id, name: s.name, photo: s.photo, order: s.order, mark: mark.get(id) ?? null });
  }
  const listCmp = (a: ListedStudent, b: ListedStudent) =>
    (a.order ?? Infinity) - (b.order ?? Infinity) || a.name.localeCompare(b.name);
  out.sort(sort === 'mark' ? (a, b) => (b.mark ?? -1) - (a.mark ?? -1) || listCmp(a, b) : listCmp);
  return out;
}

/** A mark on /20 back on the assessment's own scale (for "12/20 · 6/10"), 2 decimals at most. */
export const fromTwenty = (m20: number, max: number) => Math.round(((m20 * max) / 20) * 100) / 100;
