/**
 * Data model. Every record has a stable client-generated `id` (ULID) and an
 * `updatedAt` (ms epoch). Editable records sync with last-write-wins on
 * `updatedAt` (Phase 7). Records are soft-deleted (`deleted: 1`) so deletions
 * sync too and can be undone.
 */
export interface BaseRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** 1 = soft-deleted. Numeric so Dexie can index it. */
  deleted?: 0 | 1;
  /**
   * Set while the row sits in "Recently deleted": the id of the `trash` item it was deleted with.
   * Restore finds every row of an item through it. Missing on rows deleted the old way (undo toast only).
   */
  trashId?: string;
}

export type Category = 'attendance' | 'copybook' | 'assignments' | 'participation' | 'behavior';
export const CATEGORIES: Category[] = ['attendance', 'copybook', 'assignments', 'participation', 'behavior'];

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'justified';
export type Level = 1 | 2 | 3;

// ---------- High School ----------
export interface SchoolYear extends BaseRecord { label: string }
export interface Semester extends BaseRecord {
  yearId: string; index: 1 | 2 | 3; name: string; start?: string; end?: string; isCurrent: boolean;
}
export interface SchoolClass extends BaseRecord {
  name: string; level: Level; stream: string; weeklyHours: number;
  /** Timetable color (hex "#rrggbb"); the only place a class color is stored. Given on load if missing. */
  color?: string; notes?: string; subject?: string;
}
export interface Group extends BaseRecord { classId: string; name: string }
export interface Student extends BaseRecord {
  classId: string; groupId?: string; name: string; notes: string; photo?: string; active: boolean;
  /**
   * Permanent position in the class list (the order students were pasted or added; 1, 2, 3...).
   * Optional: rows from before Phase 4 get one on load (`domain/studentOrder.ts`). Display sorting never changes it.
   */
  order?: number;
}
/** Append-only scoring event (one tap). Scores are always computed from these. */
export interface AssessmentEvent extends BaseRecord {
  studentId: string; classId: string; semesterId: string; category: Category;
  value: number; kind: 'tap' | 'attendance'; date: string; reason?: string;
}
export interface AttendanceRecord extends BaseRecord {
  studentId: string; classId: string; semesterId: string; date: string; status: AttendanceStatus;
}
export interface GradedItem extends BaseRecord {
  classId: string; semesterId: string; type: 'test' | 'exam' | 'project'; title: string; date: string;
  /** Highest possible mark. Missing = 20 (every item made before results import). */
  max?: number;
  /** How it was made: typed in the app, or pasted from an old list. Missing = 'manual'. */
  source?: 'manual' | 'import';
}
export interface GradeEntry extends BaseRecord { itemId: string; studentId: string; mark?: number; absent?: boolean }
/**
 * Continuous Assessment BASE for one student and one semester: a total pasted from an old list or typed
 * in the Results table. Minuses recorded after `setAt` are taken away from it (never below 0). Without a
 * base, CA stays the "start at full marks" formula. Id: `cabase_<semesterId>_<studentId>` (one per student).
 */
export interface CaBase extends BaseRecord {
  classId: string; semesterId: string; studentId: string;
  /** The total, out of `max`. */
  value: number; max: number;
  /** Date of the result (may be in the past). */
  date: string;
  source: 'import' | 'manual';
  /** When it was set (ms). Only minuses recorded after this reduce it. */
  setAt: number;
}
export interface TimetableSlot extends BaseRecord {
  classId: string; groupId?: string; day: number; start: string; end: string; room?: string;
}
export interface SeatingLayout extends BaseRecord {
  classId: string; groupId?: string; name: string; rows: number; cols: number;
  seats: { index: number; studentId: string }[];
}
export interface CalendarItem extends BaseRecord {
  type: 'test' | 'exam' | 'council' | 'deadline' | 'reminder'; title: string; date: string; time?: string;
  classId?: string; notifyBefore: ('day' | 'week')[]; sourceItemId?: string;
}

// ---------- Private / VIP (never mixed with High School) ----------
export interface PrivateStudent extends BaseRecord {
  name: string; kind: 'individual' | 'group'; hourlyRate: number;
  package?: { hours: number; price: number }; notes: string; active: boolean;
  /** Usual lesson times: `time` is the start (From), `end` the optional finish (To), both "HH:MM". */
  schedule?: { day: number; time: string; end?: string }[];
  /** Timetable color (hex "#rrggbb"), as on SchoolClass. */
  color?: string; subject?: string;
}
export interface PrivateSession extends BaseRecord {
  studentId: string; date: string; durationMinutes: number; status: 'taught' | 'cancelled';
  reason?: string; rescheduledTo?: string;
}
export interface PrivatePayment extends BaseRecord { studentId: string; date: string; amount: number; note?: string }

// ---------- Timetable sessions (Update 6: classes AND VIP) ----------
/** Change for one date of a series. `{cancelled: true}` = not held that day. */
export type SessionException = { cancelled: true } | { startMin?: number; endMin?: number; room?: string; notes?: string };
export type SessionRecurrence = { type: 'weekly'; startDate: string; endDate?: string } | { type: 'once'; date: string };
/**
 * A timetable session. `classId` is a `classes` id (High School) or a `privateStudents` id (VIP).
 * Never stores a color (comes from the class). Recurring sessions are never stored expanded.
 */
export interface TimetableSession extends BaseRecord {
  classId: string; groupId?: string;
  /** 0 = Sunday. For 'once' it equals the weekday of `recurrence.date`. */
  weekday: number;
  /** Minutes from midnight. */
  startMin: number; endMin: number;
  room?: string; notes?: string;
  recurrence: SessionRecurrence;
  /** Key: 'YYYY-MM-DD' (Africa/Algiers). */
  exceptions: Record<string, SessionException>;
}

// ---------- Lesson Timer ----------
/** One part of a lesson. `icon` is a key of `lib/timer/icons.ts` (an unknown key shows the default icon). */
export interface LessonStage {
  id: string; name: string;
  /** Whole minutes, 1 to 180. */
  minutes: number;
  /** Hex "#rrggbb". */
  color: string; icon: string;
}
/** A saved lesson ("Reading lesson"). The running timer itself is never synced (see stores/lessonTimer.ts). */
export interface LessonTemplate extends BaseRecord { name: string; stages: LessonStage[] }

// ---------- Recently deleted ----------
/** What a trash item holds, for the list and the confirmation ("12 students, 230 attendance records..."). */
export interface TrashCounts {
  students: number; attendance: number; events: number; marks: number; caBases: number; seats: number;
  /** Whole-class items only. */
  groups?: number; items?: number; timetable?: number; sessions?: number; layouts?: number; calendar?: number;
}
/**
 * One delete the teacher can still restore (kept 30 days, then purged). The deleted rows stay in their own
 * tables, soft-deleted and tagged with `trashId` = this id, so the delete is one write per row and syncs like
 * any change. `deleted: 1` here = the item was restored or purged (see `ended`).
 */
export interface TrashItem extends BaseRecord {
  /** 'assessment' = one test/exam/project deleted from the Results overview (with its marks). */
  kind: 'students' | 'class' | 'assessment';
  classId: string;
  /** Class name at delete time (short, ≤80); for 'assessment' the assessment's name. */
  label: string;
  /** First few student names, for the list; for 'assessment' the class name. */
  names: string[];
  /** 'assessment' only: the deleted gradedItem. */
  itemId?: string;
  studentIds: string[];
  counts: TrashCounts;
  /** Seats the deleted students had (the seat is emptied, the layout stays). Put back on restore when still free. */
  seats: { layoutId: string; index: number; studentId: string }[];
  deletedAt: number;
  ended?: 'restored' | 'purged';
}

/** Pending change waiting to be pushed to Firestore (Phase 7). */
export interface OutboxEntry { seq?: number; table: string; id: string; at: number }
