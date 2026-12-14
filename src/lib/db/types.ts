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
export interface SchoolClass extends BaseRecord { name: string; level: Level; stream: string; weeklyHours: number }
export interface Group extends BaseRecord { classId: string; name: string }
export interface Student extends BaseRecord {
  classId: string; groupId?: string; name: string; notes: string; photo?: string; active: boolean;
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
}
export interface GradeEntry extends BaseRecord { itemId: string; studentId: string; mark?: number; absent?: boolean }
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
}
export interface PrivateSession extends BaseRecord {
  studentId: string; date: string; durationMinutes: number; status: 'taught' | 'cancelled';
  reason?: string; rescheduledTo?: string;
}
export interface PrivatePayment extends BaseRecord { studentId: string; date: string; amount: number; note?: string }

/** Pending change waiting to be pushed to Firestore (Phase 7). */
export interface OutboxEntry { seq?: number; table: string; id: string; at: number }
