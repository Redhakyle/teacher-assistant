import { CATEGORIES, type AttendanceStatus, type Category } from '../db/types';
import type { AppSettings } from './settings';
import { tallyWithAttendance } from './scoring';

/**
 * "Continuous Assessment" column of the Marks table.
 *
 * FORMULA (change it here, nowhere else):
 *   1. For each of the 5 criteria (Attendance, Copybook, Assignments, Participation, Behavior)
 *      take the net score = pluses - minuses.
 *   2. Continuous Assessment = the average of those 5 net scores, rounded to 1 decimal.
 *
 * Attendance saved with the older present/absent/late buttons still counts, converted with the
 * values on the Scoring settings page (absent -1, late -0.5, justified 0 by default).
 *
 * Returns null when the student has no plus/minus data and no attendance record yet (shown as "-").
 */
export function continuousAssessment(
  events: { category: Category; value: number }[],
  attendanceRecords: { status: AttendanceStatus }[],
  attendanceValues: AppSettings['attendanceValues']
): number | null {
  const hasData = events.length > 0 || attendanceRecords.some((r) => r.status !== 'present');
  if (!hasData) return null;
  const t = tallyWithAttendance(events, attendanceRecords, attendanceValues);
  const average = CATEGORIES.reduce((sum, c) => sum + t[c].net, 0) / CATEGORIES.length;
  return Math.round((average + Number.EPSILON) * 10) / 10;
}
