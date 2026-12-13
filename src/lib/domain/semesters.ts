import { db } from '../db/db';
import { saveMany, patch, softDelete } from '../db/repo';
import type { SchoolYear, Semester, AssessmentEvent, AttendanceRecord, GradedItem } from '../db/types';

/*
 * Fixed ids built from the year label, so the phone and the laptop create the SAME school year and
 * semesters on their own. Sync then merges them instead of making duplicates (with random ids, taps
 * made on the phone would land in a different "Semester 1" than the laptop's).
 */
export const yearId = (label: string) => `year_${label}`;
export const semesterId = (label: string, index: 1 | 2 | 3) => `sem_${label}_${index}`;

/** Algerian school year starts in September: Sep-Dec -> semester 1, Jan-Mar -> 2, Apr-Aug -> 3. */
export function guessYear(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth();
  const startYear = m >= 8 ? y : y - 1;
  const sem = m >= 8 ? 1 : m <= 2 ? 2 : 3;
  return { label: `${startYear}-${startYear + 1}`, sem: sem as 1 | 2 | 3 };
}

/** Make sure a school year with three semesters exists and exactly one semester is current. */
export async function ensureSchoolYear() {
  await normalizeYearIds();
  const years = (await db.schoolYears.toArray()).filter((y) => !y.deleted);
  if (years.length) {
    const sems = (await db.semesters.toArray()).filter((s) => !s.deleted);
    if (!sems.some((s) => s.isCurrent) && sems.length) await setCurrentSemester(sems[sems.length - 1].id);
    return;
  }
  const g = guessYear();
  await createYear(g.label, g.sem);
}

export async function createYear(label: string, current: 1 | 2 | 3 = 1) {
  const existing = await db.schoolYears.get(yearId(label));
  if (existing && !existing.deleted) { await setCurrentSemester(semesterId(label, current)); return existing; }
  const [year] = await saveMany<SchoolYear>('schoolYears', [{ id: yearId(label), label }]);
  await saveMany<Semester>('semesters', ([1, 2, 3] as const).map((i) => ({
    id: semesterId(label, i), yearId: year.id, index: i, name: '', isCurrent: false
  })));
  await setCurrentSemester(semesterId(label, current));
  return year;
}

/**
 * One-time move of years and semesters made before fixed ids existed (random ids) onto the fixed ids,
 * with every tap, attendance record and test/exam pointed at the new semester ids. Old rows are soft-deleted.
 */
export async function normalizeYearIds() {
  const years = (await db.schoolYears.toArray()).filter((y) => !y.deleted && y.id !== yearId(y.label));
  if (!years.length) return;
  const sems = (await db.semesters.toArray()).filter((s) => !s.deleted);
  const map = new Map<string, string>();
  for (const y of years) {
    if (!(await db.schoolYears.get(yearId(y.label)))) await saveMany<SchoolYear>('schoolYears', [{ id: yearId(y.label), label: y.label, createdAt: y.createdAt }]);
    for (const sm of sems.filter((x) => x.yearId === y.id)) {
      const nid = semesterId(y.label, sm.index);
      map.set(sm.id, nid);
      if (!(await db.semesters.get(nid))) {
        const { id: _i, updatedAt: _u, ...rest } = sm;
        await saveMany<Semester>('semesters', [{ ...rest, id: nid, yearId: yearId(y.label) }]);
      }
    }
  }
  const moved = <T extends { semesterId: string }>(rows: T[]) => rows.filter((r) => map.has(r.semesterId)).map((r) => ({ ...r, semesterId: map.get(r.semesterId)! }));
  const ev = moved(await db.assessmentEvents.toArray());
  const att = moved(await db.attendanceRecords.toArray());
  const items = moved(await db.gradedItems.toArray());
  if (ev.length) await saveMany<AssessmentEvent>('assessmentEvents', ev);
  if (att.length) await saveMany<AttendanceRecord>('attendanceRecords', att);
  if (items.length) await saveMany<GradedItem>('gradedItems', items);
  await softDelete('semesters', [...map.keys()]);
  await softDelete('schoolYears', years.map((y) => y.id));
}

/** Switch the current semester (every screen follows it). */
export async function setCurrentSemester(id: string) {
  const all = await db.semesters.toArray();
  for (const s of all) {
    const should = s.id === id;
    if (s.isCurrent !== should) await patch<Semester>('semesters', s.id, { isCurrent: should });
  }
}
