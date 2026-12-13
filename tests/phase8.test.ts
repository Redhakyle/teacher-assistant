import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { save, saveMany, softDelete } from '../src/lib/db/repo';
import { createBackup, parseBackup, restoreBackup, countLive, backupFileName, BACKUP_TABLES } from '../src/lib/backup/backup';
import { loadDemo, deleteDemo, hasDemo } from '../src/lib/domain/demo';
import { classReport, loadClassData } from '../src/lib/export/highSchool';
import { privateReport, loadPrivData } from '../src/lib/export/private';
import { buildXlsx } from '../src/lib/export/xlsx';
import { visualRuns, autoDir } from '../src/lib/export/bidi';
import { translate } from '../src/lib/i18n';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import type { SchoolYear, Semester, SchoolClass, Student, AssessmentEvent, PrivateStudent, PrivateSession, PrivatePayment, GradedItem, GradeEntry, AttendanceRecord } from '../src/lib/db/types';

beforeEach(async () => { _setDb(new TeacherDB('p8-' + Math.random())); });

const PHOTO = 'data:image/jpeg;base64,' + 'A'.repeat(2000);
const strip = <T extends object>(rows: T[]) => rows.map(({ updatedAt: _u, ...r }: any) => r).sort((a: any, b: any) => a.id.localeCompare(b.id));

async function seed() {
  const [c] = await saveMany<SchoolClass>('classes', [{ name: '2AS Lettres', level: 2, stream: 'L', weeklyHours: 4 }]);
  const st = await saveMany<Student>('students', [
    { classId: c.id, name: 'محمد أمين بن علي', notes: 'قريب من السبورة', active: true, photo: PHOTO },
    { classId: c.id, name: 'Yacine Benali', notes: '', active: true }
  ]);
  await save<AssessmentEvent>('assessmentEvents', { studentId: st[0].id, classId: c.id, semesterId: 's1', category: 'participation', value: 1, kind: 'tap', date: '2026-12-01' });
  const gone = await save<AssessmentEvent>('assessmentEvents', { studentId: st[1].id, classId: c.id, semesterId: 's1', category: 'behavior', value: -1, kind: 'tap', date: '2026-12-02' });
  await softDelete('assessmentEvents', [gone.id]);
  const p = await save<PrivateStudent>('privateStudents', { name: 'ريم حداد', kind: 'individual', hourlyRate: 1500, notes: '', active: true, package: { hours: 10, price: 13000 } });
  await save<PrivateSession>('privateSessions', { studentId: p.id, date: '2026-12-03', durationMinutes: 90, status: 'taught' });
  await save<PrivatePayment>('privatePayments', { studentId: p.id, date: '2026-12-04', amount: 3000 });
  await db.settings.put({ ...DEFAULT_SETTINGS, language: 'ar', teacherName: 'أ. هاشمي', pinHash: 'salt:hash', id: 'app', updatedAt: 5 } as never);
  return { c, st, p };
}

describe('backup and restore', () => {
  it('round trip: backup then replace-restore on a clean install reproduces all data', async () => {
    await seed();
    const before: Record<string, unknown[]> = {};
    for (const t of BACKUP_TABLES) before[t] = strip(await db.table(t).toArray());
    const file = await createBackup('0.8.0');
    const text = JSON.stringify(file);
    expect(backupFileName(file)).toMatch(/^teacher-assistant-backup-v1-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);

    _setDb(new TeacherDB('clean-' + Math.random())); // a fresh install
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const n = countLive(parsed.backup);
    expect([n.classes, n.students, n.photos, n.assessmentEvents, n.privateStudents, n.privateSessions, n.privatePayments]).toEqual([1, 2, 1, 1, 1, 1, 1]);
    await restoreBackup(parsed.backup, 'replace');
    for (const t of BACKUP_TABLES) expect(strip(await db.table(t).toArray()), t).toEqual(before[t]);
    const s = await db.settings.get('app');
    expect([s?.language, s?.teacherName, s?.pinHash]).toEqual(['ar', 'أ. هاشمي', 'salt:hash']);
    expect((await db.students.toArray()).find((x) => x.photo)?.photo).toBe(PHOTO);
    // Everything restored is queued for sync.
    expect(await db.outbox.count()).toBeGreaterThan(7);
  });

  it('replace removes local records that are not in the backup (soft delete, so other devices follow)', async () => {
    await seed();
    const file = await createBackup('0.8.0');
    const extra = await save<SchoolClass>('classes', { name: 'Extra', level: 1, stream: '', weeklyHours: 3 });
    const r = await restoreBackup(file, 'replace');
    expect(r.removed).toBe(1);
    expect((await db.classes.get(extra.id))?.deleted).toBe(1);
  });

  it('merge: newer updatedAt wins, nothing is deleted', async () => {
    const { c } = await seed();
    const file = await createBackup('0.8.0');
    await new Promise((r) => setTimeout(r, 5));
    await db.classes.update(c.id, { name: 'Renamed later', updatedAt: Date.now() }); // local is newer
    const newer = JSON.parse(JSON.stringify(file));
    const st = newer.tables.students[1];
    st.name = 'Yacine B.'; st.updatedAt = Date.now() + 10_000; // backup copy is newer
    const extra = await save<SchoolClass>('classes', { name: 'Kept', level: 1, stream: '', weeklyHours: 3 });
    await restoreBackup(newer, 'merge');
    expect((await db.classes.get(c.id))?.name).toBe('Renamed later');
    expect((await db.students.get(st.id))?.name).toBe('Yacine B.');
    expect((await db.classes.get(extra.id))?.deleted).toBe(0);
  });

  it('validation rejects broken or foreign files and changes nothing', async () => {
    expect(parseBackup('not json')).toMatchObject({ ok: false, error: 'json' });
    expect(parseBackup('{"hello":1}')).toMatchObject({ ok: false, error: 'notBackup' });
    expect(parseBackup('{"app":"teacher-assistant","format":99,"tables":{}}')).toMatchObject({ ok: false, error: 'newer' });
    expect(parseBackup('{"app":"teacher-assistant","format":1,"tables":{"classes":[{"name":"x"}]}}')).toMatchObject({ ok: false, error: 'invalid', detail: 'classes' });
    expect(parseBackup('{"app":"teacher-assistant","format":1,"tables":{"students":[{"id":"a","updatedAt":1},{"id":"a","updatedAt":2}]}}')).toMatchObject({ ok: false, error: 'invalid' });
    expect(parseBackup('{"app":"teacher-assistant","format":1,"tables":{"classes":[]},"unknownTable":[]}').ok).toBe(true);
  });
});

describe('exports', () => {
  const tr = (k: any, v?: any) => translate('ar', k, v);
  const opts = { tr, rtl: true, settings: { ...DEFAULT_SETTINGS }, fmtDate: (d: string) => d.split('-').reverse().join('/'), today: '2026-12-13' };

  it('High School report: scores, counts, CA, attendance, each mark and class averages', async () => {
    const [c] = await saveMany<SchoolClass>('classes', [{ name: '2AS Lettres', level: 2, stream: 'L', weeklyHours: 4 }]);
    const sem = { id: 'sem_x_1', yearId: 'year_x', index: 1 as const, name: '', isCurrent: true };
    await saveMany<SchoolYear>('schoolYears', [{ id: 'year_x', label: '2026-2027' }]);
    await saveMany<Semester>('semesters', [sem]);

    const [a, b] = await saveMany<Student>('students', [
      { classId: c.id, name: 'محمد أمين', notes: '', active: true },
      { classId: c.id, name: 'Yacine Benali', notes: '', active: true }
    ]);
    const ev = (studentId: string, category: any, value: number) => ({ studentId, classId: c.id, semesterId: sem.id, category, value, kind: 'tap' as const, date: '2026-12-01' });
    await saveMany<AssessmentEvent>('assessmentEvents', [ev(a.id, 'participation', 1), ev(b.id, 'behavior', -1), ev(b.id, 'behavior', -1)]);
    await saveMany<AttendanceRecord>('attendanceRecords', [
      { id: 'att1', studentId: a.id, classId: c.id, semesterId: sem.id, date: '2026-12-01', status: 'present' },
      { id: 'att2', studentId: b.id, classId: c.id, semesterId: sem.id, date: '2026-12-01', status: 'absent' }
    ]);
    const [item] = await saveMany<GradedItem>('gradedItems', [{ classId: c.id, semesterId: sem.id, type: 'test', title: 'الفرض 1', date: '2026-11-20' }]);
    await saveMany<GradeEntry>('gradeEntries', [{ itemId: item.id, studentId: a.id, mark: 15.5 }, { itemId: item.id, studentId: b.id, absent: true }]);

    const data = await loadClassData(c.id, sem.id);
    const rep = classReport(data!, opts);
    const t = rep.sheets[0].tables[0];
    expect(t.columns.map((x) => x.label)).toContain('التقويم المستمر (على 20)');
    expect(t.columns.at(-1)!.label).toContain('الفرض 1');
    const yacine = t.rows.find((r) => r[0] === 'Yacine Benali')!;
    // behavior: 2 minuses -> 4 - 2*0.4 = 3.2 ; attendance: absent -1 -> 3.6 ; CA = 4+4+4+3.6+3.2 = 18.8
    expect(yacine.slice(1, 11)).toEqual([3.6, 4, 4, 4, 3.2, 0, 3, 18.8, 1, 1]);
    expect(yacine.at(-1)).toBe('غائب');
    const avg = t.footer![0];
    expect(avg[0]).toBe('معدل القسم');
    expect(avg[8]).toBe(19.4); // (20 + 18.8) / 2
    expect(avg.at(-1)).toBe(15.5); // absent is not averaged
    expect(avg[6]).toBeNull(); // pluses are a count, not averaged
    expect(rep.rtl).toBe(true);
    const xml = new TextDecoder().decode(buildXlsx(rep));
    expect(xml).toContain('rightToLeft="1"');
    expect(xml).toContain('محمد أمين');
    expect(xml).not.toMatch(/[\u2066-\u2069]/);
  });

  it('Private report contains private data only', async () => {
    await seed();
    const rep = privateReport(await loadPrivData(), { tr, rtl: true, currency: 'DA', fmtDate: (d) => d, today: '2026-12-13' });
    const text = JSON.stringify(rep);
    expect(text).toContain('ريم حداد');
    expect(text).not.toContain('2AS Lettres');
    expect(text).not.toContain('Yacine');
    const summary = rep.sheets[0].tables[0].rows[0];
    // 1.5 h of a 10 h / 13 000 DA package = 1950 DA owed, 3000 paid -> balance -1050 (credit)
    expect(summary.slice(0, 4)).toEqual([1.5, 1950, 3000, -1050]);
  });

  it('bidi: Arabic runs keep logical order for shaping, numbers stay left-to-right', () => {
    expect(autoDir('Yacine Benali', 'rtl')).toBe('ltr');
    expect(autoDir('(12) محمد', 'ltr')).toBe('rtl');
    const runs = visualRuns('اختبار 1 (12/11)', 'rtl');
    expect(runs.map((r) => r.text)).toEqual(['(', '12/11', ') ', '1', 'اختبار ']);
    expect(runs.at(-1)!.shaped).toBe(true);
    // A school year after Arabic text: without an isolate the numbers swap places (standard bidi);
    // with the isolate the translation layer adds, the year keeps its order and the marks are not drawn.
    expect(visualRuns('الفصل الأول 2026-2027', 'rtl').map((r) => r.text).join('|')).toBe('2027|-|2026|الفصل الأول ');
    expect(visualRuns('الفصل الأول \u20682026-2027\u2069', 'rtl').map((r) => r.text).join('|')).toBe('2026-2027|الفصل الأول ');
  });
});

describe('demo data', () => {
  it('loads one class of 45 students and one private student, then deletes only demo data', async () => {
    const mine = await save<SchoolClass>('classes', { name: 'My class', level: 1, stream: '', weeklyHours: 3 });
    await loadDemo((k, v) => translate('en', k, v), new Date(2026, 11, 13));
    expect(await hasDemo()).toBe(true);
    const live = async (t: string) => (await db.table(t).toArray()).filter((r: any) => !r.deleted);
    const st = await live('students');
    expect(st).toHaveLength(45);
    expect(st.some((s: any) => /[؀-ۿ]/.test(s.name))).toBe(true);
    expect(st.some((s: any) => /^[A-Za-z ]+$/.test(s.name))).toBe(true);
    expect((await live('assessmentEvents')).length).toBeGreaterThan(20);
    expect((await live('calendarItems')).length).toBe(2);
    expect(await live('privateStudents')).toHaveLength(1);
    // Loading twice does not duplicate.
    await loadDemo((k, v) => translate('en', k, v), new Date(2026, 11, 13));
    expect(await live('students')).toHaveLength(45);
    // A tap the teacher adds on a demo student is removed with the demo.
    await save<AssessmentEvent>('assessmentEvents', { studentId: st[0].id, classId: st[0].classId, semesterId: 'x', category: 'participation', value: 1, kind: 'tap', date: '2026-12-13' });
    await deleteDemo();
    expect(await hasDemo()).toBe(false);
    for (const t of BACKUP_TABLES) {
      const left = (await live(t)).filter((r: any) => t !== 'schoolYears' && t !== 'semesters');
      expect(left.map((r: any) => r.id), t).toEqual(t === 'classes' ? [mine.id] : []);
    }
  });
});
