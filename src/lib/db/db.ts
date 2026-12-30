import Dexie, { type Table } from 'dexie';
import type {
  SchoolYear, Semester, SchoolClass, Group, Student, AssessmentEvent, AttendanceRecord,
  GradedItem, GradeEntry, CaBase, TimetableSlot, SeatingLayout, CalendarItem,
  PrivateStudent, PrivateSession, PrivatePayment, OutboxEntry, TrashItem, TimetableSession, LessonTemplate
} from './types';
import type { AppSettings } from '../domain/settings';

/**
 * Local database (IndexedDB via Dexie). The UI only ever reads and writes here;
 * sync (Phase 7) runs in the background from the `outbox` table.
 */
export class TeacherDB extends Dexie {
  schoolYears!: Table<SchoolYear, string>;
  semesters!: Table<Semester, string>;
  classes!: Table<SchoolClass, string>;
  groups!: Table<Group, string>;
  students!: Table<Student, string>;
  assessmentEvents!: Table<AssessmentEvent, string>;
  attendanceRecords!: Table<AttendanceRecord, string>;
  gradedItems!: Table<GradedItem, string>;
  gradeEntries!: Table<GradeEntry, string>;
  caBases!: Table<CaBase, string>;
  trash!: Table<TrashItem, string>;
  timetableSlots!: Table<TimetableSlot, string>;
  timetableSessions!: Table<TimetableSession, string>;
  lessonTemplates!: Table<LessonTemplate, string>;
  seatingLayouts!: Table<SeatingLayout, string>;
  calendarItems!: Table<CalendarItem, string>;
  privateStudents!: Table<PrivateStudent, string>;
  privateSessions!: Table<PrivateSession, string>;
  privatePayments!: Table<PrivatePayment, string>;
  settings!: Table<AppSettings & { id: string; updatedAt: number }, string>;
  outbox!: Table<OutboxEntry, number>;

  constructor(name = 'teacher-assistant') {
    super(name);
    this.version(1).stores({
      schoolYears: 'id, updatedAt',
      semesters: 'id, yearId, updatedAt',
      classes: 'id, updatedAt',
      groups: 'id, classId, updatedAt',
      students: 'id, classId, groupId, updatedAt',
      assessmentEvents: 'id, [classId+semesterId], [studentId+semesterId], updatedAt',
      attendanceRecords: 'id, [classId+semesterId+date], [studentId+semesterId], updatedAt',
      gradedItems: 'id, [classId+semesterId], updatedAt',
      gradeEntries: 'id, itemId, studentId, updatedAt',
      timetableSlots: 'id, classId, day, updatedAt',
      seatingLayouts: 'id, classId, updatedAt',
      calendarItems: 'id, date, classId, updatedAt',
      privateStudents: 'id, updatedAt',
      privateSessions: 'id, studentId, date, updatedAt',
      privatePayments: 'id, studentId, date, updatedAt',
      settings: 'id',
      outbox: '++seq, table, id'
    });
    // v2 (Results import): Continuous Assessment bases. Additive only: v1 stores are untouched.
    this.version(2).stores({
      caBases: 'id, [classId+semesterId], studentId, updatedAt'
    });
    // v3 (Phase 5): "Recently deleted". Additive only.
    this.version(3).stores({
      trash: 'id, deletedAt, updatedAt'
    });
    // v4 (Update 6): timetable sessions for classes and VIP. Additive only (old timetableSlots kept as backup).
    this.version(4).stores({
      timetableSessions: 'id, classId, weekday, updatedAt'
    });
    // v5 (Lesson Timer): saved lessons. Additive only.
    this.version(5).stores({
      lessonTemplates: 'id, updatedAt'
    });
  }
}

/** Tables that belong to the High School section. Exports/search/backups use these lists, never "all tables". */
export const HIGH_SCHOOL_TABLES = [
  'schoolYears', 'semesters', 'classes', 'groups', 'students', 'assessmentEvents', 'attendanceRecords',
  'gradedItems', 'gradeEntries', 'timetableSlots', 'seatingLayouts', 'calendarItems', 'caBases', 'trash'
] as const;
/** Tables that belong to the Private / VIP section. */
export const PRIVATE_TABLES = ['privateStudents', 'privateSessions', 'privatePayments'] as const;
/** Tables shared by both sections (Update 6 timetable: a session's classId is a class OR a VIP student;
 *  Lesson Timer templates belong to neither). */
export const SHARED_TABLES = ['timetableSessions', 'lessonTemplates'] as const;

export type DataTable = (typeof HIGH_SCHOOL_TABLES)[number] | (typeof PRIVATE_TABLES)[number] | (typeof SHARED_TABLES)[number];

export let db = new TeacherDB();
/** Tests only: swap the database instance. */
export function _setDb(next: TeacherDB) { db = next; }
