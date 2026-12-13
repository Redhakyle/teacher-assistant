import { db } from '../db/db';
import { save, saveMany, patch, softDelete, restore } from '../db/repo';
import type { AssessmentEvent, AttendanceRecord, AttendanceStatus, Category } from '../db/types';

export const todayISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Record one +1 / -1 tap. Each tap is its own append-only event with a unique id and timestamp,
 * so fast repeated taps (or taps on two devices) are never merged, lost or double-counted.
 */
export function tap(p: { studentId: string; classId: string; semesterId: string; category: Category; value: 1 | -1; date: string; reason?: string }) {
  return save<AssessmentEvent>('assessmentEvents', { ...p, kind: 'tap', reason: p.reason || undefined });
}

export const setReason = (id: string, reason: string) => patch<AssessmentEvent>('assessmentEvents', id, { reason: reason.trim() || undefined });
/** Undo = soft delete (the event stays for sync, flagged deleted). */
export const undoEvent = (id: string) => softDelete('assessmentEvents', [id]);
export const redoEvent = (id: string) => restore('assessmentEvents', [id]);

/**
 * Attendance record id is deterministic (student + date), so marking the same student on the same
 * day from two devices updates one record (last write wins) instead of creating two.
 */
export const attendanceId = (studentId: string, date: string) => `att_${studentId}_${date}`;

export async function setAttendance(p: { studentId: string; classId: string; semesterId: string; date: string }, status: AttendanceStatus | null) {
  const id = attendanceId(p.studentId, p.date);
  const prev = await db.attendanceRecords.get(id);
  if (status === null) {
    if (prev && !prev.deleted) await softDelete('attendanceRecords', [id]);
  } else {
    await save<AttendanceRecord>('attendanceRecords', { ...p, id, status, createdAt: prev?.createdAt, deleted: 0 });
  }
  return prev && !prev.deleted ? prev.status : null;
}

/** Mark every listed student present for the date, except those already marked. Returns the ids created (for undo). */
export async function markAllPresent(studentIds: string[], p: { classId: string; semesterId: string; date: string }) {
  const existing = await db.attendanceRecords.bulkGet(studentIds.map((s) => attendanceId(s, p.date)));
  const todo = studentIds.filter((_, i) => !existing[i] || existing[i]!.deleted);
  await saveMany<AttendanceRecord>('attendanceRecords',
    todo.map((studentId) => ({ id: attendanceId(studentId, p.date), studentId, ...p, status: 'present' as const, deleted: 0 as const })));
  return todo.map((s) => attendanceId(s, p.date));
}
