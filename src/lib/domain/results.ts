import { db } from '../db/db';
import { save, saveMany, softDelete } from '../db/repo';
import { CATEGORIES, type CaBase, type Category, type AttendanceStatus, type GradedItem, type GradeEntry } from '../db/types';
import type { AppSettings } from './settings';
import { caMark, roundMark, tallyWithAttendance } from './scoring';
import { createItem, deleteItem, entryId, type GradeType } from './grades';

/**
 * Results: tests / exams / projects pasted from old lists (stored as the usual gradedItems + gradeEntries,
 * with `max` and `source: 'import'`), and the Continuous Assessment BASE (table `caBases`).
 *
 * Continuous Assessment in the Results table:
 *   - No base: the existing "start at full marks" total (domain/scoring.ts caMark), out of the sum of the
 *     five component weights (Scoring settings: attendance, participation, behavior, copybook, assignments).
 *   - With a base (pasted or typed total): final = max(0, base - minuses recorded AFTER the base was set).
 *     One minus is worth the same as in the start-at-full formula (weight / max penalties of its
 *     component); attendance counts with the Scoring attendance values. Pluses never raise a base.
 *     A base with another maximum is scaled to the CA maximum first. Existing minus records are only read.
 */

export const caBaseId = (semesterId: string, studentId: string) => `cabase_${semesterId}_${studentId}`;

type Scoring = Pick<AppSettings, 'weights' | 'maxPenalties' | 'rounding' | 'attendanceValues'>;
type Ev = { category: Category; value: number; createdAt: number };
type Rec = { status: AttendanceStatus; updatedAt: number };

/** Maximum of Continuous Assessment = sum of the five component weights (20 by default). */
export const caMaxOf = (s: Pick<AppSettings, 'weights'>) => CATEGORIES.reduce((a, c) => a + s.weights[c], 0);

/** Points taken away by minuses recorded after `since` (ms), in CA points. */
export function minusPointsSince(events: Ev[], records: Rec[], since: number, s: Scoring): number {
  const step = (c: Category) => (s.weights[c] > 0 ? s.weights[c] / Math.max(1, s.maxPenalties[c]) : 0);
  let pts = 0;
  for (const e of events) if (e.value < 0 && e.createdAt > since) pts += -e.value * step(e.category);
  for (const r of records) {
    if (r.updatedAt <= since || r.status === 'present') continue;
    const v = s.attendanceValues[r.status];
    if (v < 0) pts += -v * step('attendance');
  }
  return pts;
}

export interface CaResult { value: number; max: number; base: CaBase | null; minus: number }

/** Continuous Assessment of one student (events/records already filtered to the student + semester). */
export function caResult(base: CaBase | null | undefined, events: Ev[], records: Rec[], s: Scoring): CaResult {
  const max = caMaxOf(s);
  if (!base) {
    const t = tallyWithAttendance(events, records, s.attendanceValues);
    return { value: Math.round(caMark(t, s).total * 100) / 100, max, base: null, minus: 0 };
  }
  const scaled = base.max > 0 ? (base.value * max) / base.max : base.value;
  const minus = minusPointsSince(events, records, base.setAt, s);
  // Last round to 2 decimals only removes float noise (14.600000000000001).
  return { value: Math.round(roundMark(Math.max(0, scaled - minus), s.rounding) * 100) / 100, max, base, minus };
}

// ---------------------------------------------------------------- writes

/** Typed CA total in the Results table (out of the CA maximum). */
export async function setCaBase(classId: string, semesterId: string, studentId: string, value: number, max: number, date: string, source: CaBase['source'] = 'manual') {
  const id = caBaseId(semesterId, studentId);
  const prev = await db.caBases.get(id);
  await save<CaBase>('caBases', { id, classId, semesterId, studentId, value, max, date, source, setAt: Date.now(), createdAt: prev?.createdAt, deleted: 0 });
}

/** Remove a base: the student goes back to the automatic formula. */
export const clearCaBase = (semesterId: string, studentId: string) => softDelete('caBases', [caBaseId(semesterId, studentId)]);

export interface ImportInput {
  classId: string; semesterId: string; category: GradeType | 'ca';
  title: string; date: string; max: number;
  rows: { studentId: string; value: number | null; absent: boolean }[];
}

/**
 * Save a reviewed paste. Tests/exams/projects: a NEW item (source 'import') with one mark per row.
 * CA: one base per row (absent rows are skipped: no base). Returns an undo for "Undo last import".
 */
export async function saveImport(input: ImportInput): Promise<{ undo: () => Promise<void>; itemId?: string; count: number }> {
  if (input.category === 'ca') {
    const rows = input.rows.filter((r) => r.value !== null && !r.absent);
    const ids = rows.map((r) => caBaseId(input.semesterId, r.studentId));
    const before = await db.caBases.bulkGet(ids);
    const now = Date.now();
    await saveMany<CaBase>('caBases', rows.map((r, i) => ({
      id: ids[i], classId: input.classId, semesterId: input.semesterId, studentId: r.studentId,
      value: r.value as number, max: input.max, date: input.date, source: 'import', setAt: now,
      createdAt: before[i]?.createdAt, deleted: 0
    })));
    return {
      count: rows.length,
      undo: async () => {
        // Put back what was there before (an older base), or remove the new one.
        const back = before.filter((b): b is CaBase => !!b);
        if (back.length) await saveMany<CaBase>('caBases', back.map(({ updatedAt: _u, ...b }) => b));
        const fresh = ids.filter((_, i) => !before[i]);
        if (fresh.length) await softDelete('caBases', fresh);
      }
    };
  }
  const item = await createItem({
    classId: input.classId, semesterId: input.semesterId, type: input.category,
    title: input.title, date: input.date, max: input.max, source: 'import'
  }, false);
  await saveMany<GradeEntry>('gradeEntries', input.rows.map((r) => ({
    id: entryId(item.id, r.studentId), itemId: item.id, studentId: r.studentId,
    mark: r.absent || r.value === null ? undefined : r.value, absent: r.absent || r.value === null
  })));
  return { itemId: item.id, count: input.rows.length, undo: async () => { await deleteItem(item.id); } };
}

/** Same category, name and date already exists in this class (warn before importing twice). */
export function sameAssessment(items: Pick<GradedItem, 'type' | 'title' | 'date' | 'deleted'>[], category: string, title: string, date: string) {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return items.some((i) => !i.deleted && i.type === category && i.date === date && norm(i.title) === norm(title));
}

/** Semester whose dates contain `date`, else the current one. */
export function semesterForDate<T extends { id: string; start?: string; end?: string }>(sems: T[], date: string, fallback?: T): T | undefined {
  return sems.find((s) => s.start && s.end && s.start <= date && date <= s.end) ?? fallback;
}

/** Column statistics ignoring absent / empty: average, highest, lowest. */
export function colStats(values: (number | null | undefined)[]) {
  const v = values.filter((x): x is number => typeof x === 'number');
  if (!v.length) return { avg: null, max: null, min: null, n: 0 };
  return { avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100, max: Math.max(...v), min: Math.min(...v), n: v.length };
}
