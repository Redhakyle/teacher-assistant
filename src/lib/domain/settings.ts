import type { Category } from '../db/types';

export type Language = 'en' | 'ar';
export type Theme = 'light' | 'dark' | 'system';
export type Rounding = 'none' | '0.25' | '0.5' | '0.1';

export interface AppSettings {
  language: Language;
  theme: Theme;
  teacherName: string;
  /** Points per category; default 4 each = 20. */
  weights: Record<Category, number>;
  /** Net minus taps that bring a category to 0. Default 10. */
  maxPenalties: Record<Category, number>;
  /** Attendance: value of each status as a tap (absent -1, late -0.5, justified 0). */
  attendanceValues: { absent: number; late: number; justified: number };
  rounding: Rounding;
  thresholds: { caBelow: number; attendanceBelowPct: number; netMinusesIn30Days: number };
  currency: string;
  /** School week days, 0 = Sunday. Default Sunday to Thursday. */
  weekDays: number[];
  /** First day of the timetable week, 0 = Sunday (default). */
  weekStart: number;
  pinHash?: string;
  notifications: { enabled: boolean };
  lastBackupAt?: number;
}

const CAT4 = { attendance: 4, copybook: 4, assignments: 4, participation: 4, behavior: 4 };
const CAT10 = { attendance: 10, copybook: 10, assignments: 10, participation: 10, behavior: 10 };

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  theme: 'system',
  teacherName: '',
  weights: { ...CAT4 },
  maxPenalties: { ...CAT10 },
  attendanceValues: { absent: -1, late: -0.5, justified: 0 },
  rounding: '0.1',
  thresholds: { caBelow: 10, attendanceBelowPct: 80, netMinusesIn30Days: 5 },
  currency: 'DA',
  weekDays: [0, 1, 2, 3, 4],
  weekStart: 0,
  notifications: { enabled: false }
};
