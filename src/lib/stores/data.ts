import { liveQuery } from 'dexie';
import { readable, derived, type Readable } from 'svelte/store';
import { db } from '../db/db';
import type { SchoolClass, Group, Student, Semester, SchoolYear, TimetableSession, LessonTemplate } from '../db/types';
import { getListOrder, sortStudents } from '../domain/studentOrder';
import { display } from './display';
import { settings } from './settings';

/** Wrap a Dexie live query as a Svelte store: re-runs whenever the tables it reads change. */
export function live<T>(query: () => Promise<T>, initial: T): Readable<T> {
  return readable(initial, (set) => {
    const sub = liveQuery(query).subscribe({ next: set, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
  });
}

const alive = <T extends { deleted?: 0 | 1 }>(rows: T[]) => rows.filter((r) => !r.deleted);
const byName = new Intl.Collator(['ar', 'en'], { sensitivity: 'base', numeric: true });

export const classes = live(async () =>
  alive(await db.classes.toArray()).sort((a, b) => a.level - b.level || byName.compare(a.name, b.name)), [] as SchoolClass[]);
export const groups = live(async () => alive(await db.groups.toArray()).sort((a, b) => byName.compare(a.name, b.name)), [] as Group[]);
/**
 * Students in pure class-list order (`order` field = pasted/added order), whatever the display sort.
 * Use this for anything that maps a plain column of numbers to a class (results paste).
 */
export const listStudents = live(async () => getListOrder(alive(await db.students.toArray())), [] as Student[]);
/**
 * Students as the teacher chose to see them (device setting `studentSort`: list order, A→Z, Z→A).
 * Every roster reads this, so all screens, row numbers and keyboard Up/Down follow the same order.
 */
export const students = derived([listStudents, display, settings], ([$l, $d, $s]) =>
  $d.studentSort === 'list' ? $l : sortStudents($l, $d.studentSort, $s.language));
export const schoolYears = live(async () => alive(await db.schoolYears.toArray()).sort((a, b) => a.label.localeCompare(b.label)), [] as SchoolYear[]);
export const semesters = live(async () => alive(await db.semesters.toArray()).sort((a, b) => a.index - b.index), [] as Semester[]);

export const currentSemester = derived(semesters, ($s) => $s.find((x) => x.isCurrent) ?? $s[$s.length - 1]);

/** Student count per class id. */
export const studentCounts = derived(students, ($s) => {
  const m = new Map<string, number>();
  for (const s of $s) m.set(s.classId, (m.get(s.classId) ?? 0) + 1);
  return m;
});

/** Update 6 timetable sessions (classes and VIP), not expanded. */
export const ttSessions = live(async () => alive(await db.timetableSessions.toArray()), [] as TimetableSession[]);

/** Lesson Timer templates by name; null until the first read answers. */
export const lessonTemplates = live<LessonTemplate[] | null>(async () => alive(await db.lessonTemplates.toArray()).sort((a, b) => byName.compare(a.name, b.name)), null);
