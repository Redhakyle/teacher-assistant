import { db, HIGH_SCHOOL_TABLES, PRIVATE_TABLES, SHARED_TABLES, type DataTable } from '../db/db';
import { saveMany, softDelete } from '../db/repo';
import type {
  SchoolClass, Group, Student, AssessmentEvent, AttendanceRecord, AttendanceStatus, GradedItem, GradeEntry,
  CalendarItem, TimetableSlot, PrivateStudent, PrivateSession, PrivatePayment, Category
} from '../db/types';
import { ensureSchoolYear } from './semesters';
import { attendanceId } from './assessment';
import { entryId } from './grades';
import type { Key } from '../i18n';

/**
 * Demo data: one class of 45 students (Arabic and Latin names) with taps, attendance, a test with
 * marks, calendar events and timetable slots, plus one private student. Every demo record id starts
 * with "demo_" (or contains a demo id, for attendance and marks), so it can be removed in one go
 * without touching the teacher's own data. Loading twice overwrites instead of duplicating.
 */
export const DEMO = 'demo_';
const CLASS_ID = `${DEMO}class`;
const PRIV_ID = `${DEMO}priv`;

const AR_FIRST = ['محمد أمين', 'فاطمة الزهراء', 'عبد الرحمن', 'ياسمين', 'أيوب', 'مريم', 'إسحاق', 'خديجة', 'وليد', 'آية', 'عبد الله', 'سارة', 'هشام', 'نور الهدى', 'زكريا', 'إكرام', 'رياض', 'شيماء', 'أنس', 'هبة', 'سفيان', 'رميساء', 'بلال', 'أسماء', 'عماد', 'دعاء', 'إلياس', 'منال', 'يوسف', 'لينة'];
const AR_LAST = ['بن علي', 'بوزيد', 'حداد', 'قاسمي', 'بلقاسم', 'مرابط', 'سعيدي', 'شريف', 'بن يحيى', 'زروقي'];
const LATIN = ['Yacine Benali', 'Lina Haddad', 'Rayan Mansouri', 'Sarah Belkacem', 'Amine Khelifi', 'Ines Bouzid', 'Karim Saadi', 'Melissa Ait Ahmed', 'Nassim Djebbar', 'Lydia Ouali', 'Walid Hamidi', 'Amira Cherif', 'Mehdi Larbi', 'Nesrine Toumi', 'Adam Rahmani'];

/** Small deterministic random generator, so the demo is the same every time. */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The last n school days (Sunday to Thursday) before today, oldest first. */
function schoolDays(n: number, today: Date) {
  const out: string[] = [];
  const d = new Date(today);
  while (out.length < n) { d.setDate(d.getDate() - 1); if (d.getDay() <= 4) out.unshift(isoDay(d)); }
  return out;
}
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return isoDay(x); };

export async function hasDemo() {
  const c = await db.classes.get(CLASS_ID);
  return !!c && !c.deleted;
}

export async function loadDemo(tr: (k: Key, v?: Record<string, string | number>) => string, today = new Date()) {
  await ensureSchoolYear();
  const sem = (await db.semesters.toArray()).find((s) => s.isCurrent && !s.deleted) ?? (await db.semesters.toArray()).find((s) => !s.deleted);
  if (!sem) throw new Error('no semester');
  const semesterId = sem.id;
  const rand = rng(2026);
  const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, '');

  await saveMany<SchoolClass>('classes', [{ id: CLASS_ID, name: plain(tr('demo.className')), level: 2, stream: 'LPh', weeklyHours: 4, deleted: 0 }]);
  const groups = [1, 2].map((n) => ({ id: `${DEMO}group_${n}`, classId: CLASS_ID, name: plain(tr('demo.group', { n })), deleted: 0 as const }));
  await saveMany<Group>('groups', groups);

  const names = [...AR_FIRST.map((f, i) => `${f} ${AR_LAST[i % AR_LAST.length]}`), ...LATIN];
  const students = names.map((name, i) => ({
    id: `${DEMO}st_${String(i + 1).padStart(2, '0')}`, classId: CLASS_ID, groupId: groups[i % 2].id,
    name, notes: '', active: true, deleted: 0 as const
  }));
  await saveMany<Student>('students', students);

  // Attendance for 6 past school days, mostly present.
  const days = schoolDays(6, today);
  const att: Partial<AttendanceRecord>[] = [];
  for (const date of days) for (const st of students) {
    const x = rand();
    const status: AttendanceStatus = x < 0.06 ? 'absent' : x < 0.1 ? 'late' : x < 0.12 ? 'justified' : 'present';
    att.push({ id: attendanceId(st.id, date), studentId: st.id, classId: CLASS_ID, semesterId, date, status, deleted: 0 });
  }
  await saveMany<AttendanceRecord>('attendanceRecords', att as AttendanceRecord[]);

  // Pluses and minuses spread over those days.
  const cats: Category[] = ['participation', 'participation', 'participation', 'copybook', 'assignments', 'behavior'];
  const events: Partial<AssessmentEvent>[] = [];
  let n = 0;
  for (const st of students) {
    const count = Math.floor(rand() * 6);
    for (let k = 0; k < count; k++) {
      const category = cats[Math.floor(rand() * cats.length)];
      const value = category === 'participation' ? (rand() < 0.75 ? 1 : -1) : rand() < 0.3 ? 1 : -1;
      events.push({ id: `${DEMO}ev_${++n}`, studentId: st.id, classId: CLASS_ID, semesterId, category, value, kind: 'tap', date: days[Math.floor(rand() * days.length)], deleted: 0 });
    }
  }
  await saveMany<AssessmentEvent>('assessmentEvents', events as AssessmentEvent[]);

  // A marked test and an upcoming exam.
  const test = { id: `${DEMO}test1`, classId: CLASS_ID, semesterId, type: 'test' as const, title: plain(tr('demo.test')), date: days[2], deleted: 0 as const };
  const exam = { id: `${DEMO}exam`, classId: CLASS_ID, semesterId, type: 'exam' as const, title: plain(tr('demo.exam')), date: addDays(today, 14), deleted: 0 as const };
  await saveMany<GradedItem>('gradedItems', [test, exam]);
  await saveMany<GradeEntry>('gradeEntries', students.map((st) => {
    const absent = rand() < 0.04;
    const mark = Math.round((6 + rand() * 13.5) * 4) / 4;
    return { id: entryId(test.id, st.id), itemId: test.id, studentId: st.id, ...(absent ? { absent: true } : { mark }), deleted: 0 as const };
  }));
  await saveMany<CalendarItem>('calendarItems', [
    { id: `${DEMO}cal_exam`, type: 'exam', title: exam.title, date: exam.date, classId: CLASS_ID, notifyBefore: ['day', 'week'], sourceItemId: exam.id, deleted: 0 },
    { id: `${DEMO}cal_council`, type: 'council', title: plain(tr('demo.council')), date: addDays(today, 21), time: '14:00', classId: CLASS_ID, notifyBefore: ['day'], deleted: 0 }
  ]);
  await saveMany<TimetableSlot>('timetableSlots', [
    { id: `${DEMO}slot_1`, classId: CLASS_ID, day: 0, start: '08:00', end: '09:00', room: '12', deleted: 0 },
    { id: `${DEMO}slot_2`, classId: CLASS_ID, day: 2, start: '10:00', end: '11:00', room: '12', deleted: 0 },
    { id: `${DEMO}slot_3`, classId: CLASS_ID, groupId: groups[0].id, day: 3, start: '13:00', end: '14:00', room: 'Lab', deleted: 0 }
  ]);

  // One private student with a package, a few sessions (one cancelled) and a payment.
  await saveMany<PrivateStudent>('privateStudents', [{
    id: PRIV_ID, name: 'ريم حداد', kind: 'individual', hourlyRate: 1500, package: { hours: 10, price: 13000 },
    notes: '', active: true, schedule: [{ day: 1, time: '17:00' }], deleted: 0
  }]);
  const sd = schoolDays(8, today);
  await saveMany<PrivateSession>('privateSessions', [
    { id: `${DEMO}ps_1`, studentId: PRIV_ID, date: sd[0], durationMinutes: 90, status: 'taught', deleted: 0 },
    { id: `${DEMO}ps_2`, studentId: PRIV_ID, date: sd[3], durationMinutes: 60, status: 'cancelled', reason: 'Exam week', deleted: 0 },
    { id: `${DEMO}ps_3`, studentId: PRIV_ID, date: sd[5], durationMinutes: 120, status: 'taught', deleted: 0 },
    { id: `${DEMO}ps_4`, studentId: PRIV_ID, date: sd[7], durationMinutes: 90, status: 'taught', deleted: 0 }
  ]);
  await saveMany<PrivatePayment>('privatePayments', [{ id: `${DEMO}pp_1`, studentId: PRIV_ID, date: sd[1], amount: 6000, deleted: 0 }]);
}

/**
 * Delete every demo record, and anything the teacher recorded on demo records (taps, marks, attendance,
 * seating). Soft delete, so it syncs to other devices.
 */
export async function deleteDemo() {
  const demoIds = new Set<string>();
  const tables = [...HIGH_SCHOOL_TABLES, ...PRIVATE_TABLES, ...SHARED_TABLES] as DataTable[];
  for (const t of tables) for (const r of await db.table(t).toArray()) if (String(r.id).startsWith(DEMO)) demoIds.add(r.id);
  const linked = (r: Record<string, unknown>) =>
    ['classId', 'studentId', 'itemId', 'sourceItemId'].some((k) => typeof r[k] === 'string' && demoIds.has(r[k] as string));
  let n = 0;
  for (const t of tables) {
    const ids = (await db.table(t).toArray())
      .filter((r) => !r.deleted && (String(r.id).startsWith(DEMO) || linked(r)))
      .map((r) => r.id as string);
    if (ids.length) { await softDelete(t, ids); n += ids.length; }
  }
  return n;
}
