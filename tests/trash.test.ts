import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { createClass, addStudents, replaceStudents, deleteStudent } from '../src/lib/domain/school';
import { moveToTrash, restoreTrash, purgeTrash, purgeExpired, previewTrash, daysLeft } from '../src/lib/domain/trash';
import { save, saveMany, all } from '../src/lib/db/repo';
import { getListOrder } from '../src/lib/domain/studentOrder';
import type { Student, SeatingLayout } from '../src/lib/db/types';

beforeEach(() => { _setDb(new TeacherDB('t-' + Math.random())); });

const SEM = 'sem_2026-2027_1';
async function setup() {
  const c = await createClass({ name: '2AS', level: 2, stream: 'Lit', weeklyHours: 4 }, ['A']);
  const g = (await db.groups.toArray())[0];
  const st = await addStudents(c.id, ['Sara', 'Omar', 'Lina', 'Yacine'], g.id);
  const other = await createClass({ name: '1AS', level: 1, stream: '', weeklyHours: 3 });
  const [o] = await addStudents(other.id, ['Other']);
  for (const s of [...st, o]) {
    await save<any>('attendanceRecords', { id: `att_${s.id}_2026-12-01`, studentId: s.id, classId: s.classId, semesterId: SEM, date: '2026-12-01', status: 'absent' });
    await save<any>('assessmentEvents', { studentId: s.id, classId: s.classId, semesterId: SEM, category: 'behavior', value: -1, kind: 'tap', date: '2026-12-01' });
  }
  const item = await save<any>('gradedItems', { classId: c.id, semesterId: SEM, type: 'test', title: 'T1', date: '2026-12-02' });
  await saveMany<any>('gradeEntries', st.map((s) => ({ id: `grade_${item.id}_${s.id}`, itemId: item.id, studentId: s.id, mark: 12 })));
  await save<any>('caBases', { id: `cabase_${SEM}_${st[0].id}`, classId: c.id, semesterId: SEM, studentId: st[0].id, value: 15, max: 20, date: '2026-12-01', source: 'manual', setAt: 1 });
  const layout = await save<SeatingLayout>('seatingLayouts', { classId: c.id, name: 'Room', rows: 2, cols: 4, seats: st.map((s, i) => ({ index: i, studentId: s.id })) });
  await save<any>('timetableSlots', { classId: c.id, day: 1, start: '08:00', end: '09:00' });
  return { c, g, st, other, o, item, layout };
}

describe('Recently deleted (trash)', () => {
  it('deleting 3 students takes their data and seats, leaves everyone else untouched; restore puts all back', async () => {
    const { c, st, o, layout } = await setup();
    const before = await db.attendanceRecords.get(`att_${o.id}_2026-12-01`);
    const target = { kind: 'students' as const, classId: c.id, studentIds: [st[0].id, st[1].id, st[2].id] };
    const p = await previewTrash(target);
    expect(p.counts).toMatchObject({ students: 3, attendance: 3, events: 3, marks: 3, caBases: 1, seats: 3 });
    const item = (await moveToTrash(target))!;
    expect((await all<Student>('students')).map((s) => s.name).sort()).toEqual(['Other', 'Yacine']);
    expect((await all('attendanceRecords')).length).toBe(2);
    expect((await all('gradeEntries')).length).toBe(1);
    expect(await all('caBases')).toHaveLength(0);
    expect((await db.seatingLayouts.get(layout.id))!.seats).toEqual([{ index: 3, studentId: st[3].id }]);
    // Nobody else's data changed.
    expect(await db.attendanceRecords.get(`att_${o.id}_2026-12-01`)).toEqual(before);
    // Every deleted row carries the trash id (no orphans).
    for (const t of ['students', 'attendanceRecords', 'assessmentEvents', 'gradeEntries', 'caBases'] as const) {
      for (const r of (await db.table(t).toArray()).filter((r) => r.deleted)) expect(r.trashId).toBe(item.id);
    }
    const r = await restoreTrash(item.id);
    expect(r).toMatchObject({ ok: true, students: 3, renumbered: false, seatsBack: 3 });
    const live = getListOrder(await all<Student>('students')).filter((s) => s.classId === c.id);
    expect(live.map((s) => [s.name, s.order])).toEqual([['Sara', 1], ['Omar', 2], ['Lina', 3], ['Yacine', 4]]);
    expect(live[0].groupId).toBeDefined();
    expect((await all('attendanceRecords')).length).toBe(5);
    expect((await all('gradeEntries')).length).toBe(4);
    expect(await all('caBases')).toHaveLength(1);
    expect((await db.seatingLayouts.get(layout.id))!.seats.map((s) => s.index)).toEqual([0, 1, 2, 3]);
    expect((await db.students.get(st[0].id))!.trashId).toBeUndefined();
    expect((await db.trash.get(item.id))!.ended).toBe('restored');
  });

  it('delete all students keeps the class; a new paste starts at 1; restoring the old list goes after it', async () => {
    const { c, st } = await setup();
    const item = (await moveToTrash({ kind: 'students', classId: c.id, studentIds: st.map((s) => s.id) }))!;
    expect((await db.classes.get(c.id))!.deleted).toBe(0);
    expect(await all('groups')).toHaveLength(1);
    expect(await all('timetableSlots')).toHaveLength(1);
    expect(await all('gradedItems')).toHaveLength(1);
    const fresh = await addStudents(c.id, ['New1', 'New2']);
    expect(fresh.map((s) => s.order)).toEqual([1, 2]);
    const r = await restoreTrash(item.id);
    expect(r.renumbered).toBe(true);
    const live = getListOrder(await all<Student>('students')).filter((s) => s.classId === c.id);
    expect(live.map((s) => s.name)).toEqual(['New1', 'New2', 'Sara', 'Omar', 'Lina', 'Yacine']);
    expect(new Set(live.map((s) => s.order)).size).toBe(6);
  });

  it('deleting a whole class takes everything in it; restore recreates it', async () => {
    const { c, other } = await setup();
    const p = await previewTrash({ kind: 'class', classId: c.id });
    expect(p.counts).toMatchObject({ students: 4, groups: 1, items: 1, timetable: 1, layouts: 1, marks: 4 });
    const item = (await moveToTrash({ kind: 'class', classId: c.id }))!;
    expect((await all('classes')).map((x: any) => x.id)).toEqual([other.id]);
    expect(await all('timetableSlots')).toHaveLength(0);
    expect(await all('seatingLayouts')).toHaveLength(0);
    expect(await all('gradedItems')).toHaveLength(0);
    expect(await all('students')).toHaveLength(1);
    await restoreTrash(item.id);
    expect(await all('classes')).toHaveLength(2);
    expect(await all('students')).toHaveLength(5);
    expect(await all('timetableSlots')).toHaveLength(1);
    expect((await all<SeatingLayout>('seatingLayouts'))[0].seats).toHaveLength(4);
    expect(await all('gradeEntries')).toHaveLength(4);
  });

  it('restoring students of a deleted class brings the class back first', async () => {
    const { c, st } = await setup();
    const one = (await moveToTrash({ kind: 'students', classId: c.id, studentIds: [st[0].id] }))!;
    await moveToTrash({ kind: 'class', classId: c.id });
    const r = await restoreTrash(one.id);
    expect(r.classRestored).toBe(true);
    expect((await db.classes.get(c.id))!.deleted).toBe(0);
    expect((await all<Student>('students')).filter((s) => s.classId === c.id)).toHaveLength(4);
  });

  it('replace existing students: old ones to trash, new list from 1, undo puts it back', async () => {
    const { c } = await setup();
    const r = await replaceStudents(c.id, ['X', 'Y']);
    const live = getListOrder(await all<Student>('students')).filter((s) => s.classId === c.id);
    expect(live.map((s) => [s.name, s.order])).toEqual([['X', 1], ['Y', 2]]);
    await r.undo();
    const back = getListOrder(await all<Student>('students')).filter((s) => s.classId === c.id);
    expect(back.map((s) => [s.name, s.order])).toEqual([['Sara', 1], ['Omar', 2], ['Lina', 3], ['Yacine', 4]]);
  });

  it('purge: only after 30 days (or Delete forever); erases names and photos, keeps rows soft-deleted', async () => {
    const { st } = await setup();
    await db.students.update(st[0].id, { photo: 'data:image/png;base64,xx' });
    await deleteStudent(st[0].id);
    const item = (await db.trash.toArray())[0];
    expect(daysLeft(item, item.deletedAt)).toBe(30);
    expect(await purgeExpired(item.deletedAt + 29 * 86_400_000)).toBe(0);
    expect((await db.students.get(st[0].id))!.photo).toBeDefined();
    expect(await purgeExpired(item.deletedAt + 30 * 86_400_000)).toBe(1);
    const s = (await db.students.get(st[0].id))!;
    expect(s.deleted).toBe(1);
    expect(s.name).toBe('');
    expect(s.photo).toBeUndefined();
    expect((await db.trash.get(item.id))!.ended).toBe('purged');
    expect(await purgeTrash(item.id)).toBe(false);
    expect((await restoreTrash(item.id)).ok).toBe(false);
  });

  it('deleting one assessment takes its marks and calendar item only; restore puts them back', async () => {
    const { c, st, item } = await setup();
    const keep = await save<any>('gradedItems', { classId: c.id, semesterId: SEM, type: 'exam', title: 'E1', date: '2026-12-03' });
    await save<any>('gradeEntries', { id: `grade_${keep.id}_${st[0].id}`, itemId: keep.id, studentId: st[0].id, mark: 9 });
    await save<any>('calendarItems', { type: 'test', title: 'T1', date: '2026-12-02', classId: c.id, notifyBefore: [], sourceItemId: item.id });
    const target = { kind: 'assessment' as const, classId: c.id, itemId: item.id };
    const p = await previewTrash(target);
    expect(p.counts).toMatchObject({ students: 0, marks: 4, items: 1, calendar: 1, caBases: 0 });
    expect(p.label).toBe('T1');
    const t = (await moveToTrash(target))!;
    expect(t).toMatchObject({ kind: 'assessment', itemId: item.id, label: 'T1', names: ['2AS'] });
    expect((await all<any>('gradedItems')).map((i) => i.title)).toEqual(['E1']);
    expect(await all('gradeEntries')).toHaveLength(1);
    expect(await all('calendarItems')).toHaveLength(0);
    expect(await all('students')).toHaveLength(5); // nobody else touched
    expect(await all('caBases')).toHaveLength(1);
    expect(await moveToTrash(target)).toBeNull(); // already gone (e.g. other device)
    expect((await restoreTrash(t.id)).ok).toBe(true);
    expect(await all('gradedItems')).toHaveLength(2);
    expect(await all('gradeEntries')).toHaveLength(5);
    expect(await all('calendarItems')).toHaveLength(1);
  });

  it('an assessment deleted before its class stays in the trash on its own when the class is restored', async () => {
    const { c, item } = await setup();
    const a = (await moveToTrash({ kind: 'assessment', classId: c.id, itemId: item.id }))!;
    const k = (await moveToTrash({ kind: 'class', classId: c.id }))!;
    await restoreTrash(k.id);
    expect(await all('gradedItems')).toHaveLength(0);
    // Restoring the assessment later still works (and a deleted class would be brought back first).
    await moveToTrash({ kind: 'class', classId: c.id });
    const r = await restoreTrash(a.id);
    expect(r).toMatchObject({ ok: true, classRestored: true });
    expect(await all('gradedItems')).toHaveLength(1);
    expect(await all('gradeEntries')).toHaveLength(4);
  });

  it('every write goes to the outbox (so the other device gets the same result)', async () => {
    const { c, st } = await setup();
    await db.outbox.clear();
    await moveToTrash({ kind: 'students', classId: c.id, studentIds: [st[0].id] });
    const tables = new Set((await db.outbox.toArray()).map((e) => e.table));
    expect([...tables].sort()).toEqual(['assessmentEvents', 'attendanceRecords', 'caBases', 'gradeEntries', 'seatingLayouts', 'students', 'trash'].sort());
  });
});
