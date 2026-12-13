import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { createClass, addStudents, deleteClass, deleteStudent, deleteGroup } from '../src/lib/domain/school';
import { ensureSchoolYear, setCurrentSemester, guessYear, yearId, semesterId } from '../src/lib/domain/semesters';
import { saveMany } from '../src/lib/db/repo';
import { all } from '../src/lib/db/repo';

beforeEach(() => { _setDb(new TeacherDB('t-' + Math.random())); });

describe('classes and students', () => {
  it('deleting a class removes its groups and students, and undo restores exactly them', async () => {
    const c = await createClass({ name: '2AS', level: 2, stream: 'Lit', weeklyHours: 4 }, ['A', 'B']);
    await addStudents(c.id, ['Sara', 'محمد', 'Yacine']);
    const other = await createClass({ name: '1AS', level: 1, stream: '', weeklyHours: 3 });
    await addStudents(other.id, ['Omar']);
    const undo = await deleteClass(c.id);
    expect((await all('students')).map((s: any) => s.name)).toEqual(['Omar']);
    expect(await all('groups')).toHaveLength(0);
    await undo();
    expect(await all('students')).toHaveLength(4);
    expect(await all('groups')).toHaveLength(2);
    expect(await all('classes')).toHaveLength(2);
  });
  it('deleting a group keeps its students; undo puts them back', async () => {
    const c = await createClass({ name: 'X', level: 1, stream: '', weeklyHours: 3 }, ['A']);
    const g = (await db.groups.toArray())[0];
    const [s] = await addStudents(c.id, ['Lina'], g.id);
    const undo = await deleteGroup(g.id);
    expect((await db.students.get(s.id))?.groupId).toBeUndefined();
    await undo();
    expect((await db.students.get(s.id))?.groupId).toBe(g.id);
  });
  it('student delete is undoable', async () => {
    const c = await createClass({ name: 'X', level: 1, stream: '', weeklyHours: 3 });
    const [s] = await addStudents(c.id, ['Lina']);
    const undo = await deleteStudent(s.id);
    expect(await all('students')).toHaveLength(0);
    await undo();
    expect(await all('students')).toHaveLength(1);
  });
});

describe('semesters', () => {
  it('creates one year with three semesters and exactly one current', async () => {
    await ensureSchoolYear();
    await ensureSchoolYear();
    expect(await db.schoolYears.count()).toBe(1);
    const sems = await db.semesters.toArray();
    expect(sems).toHaveLength(3);
    expect(sems.filter((s) => s.isCurrent)).toHaveLength(1);
    await setCurrentSemester(sems[2].id);
    expect((await db.semesters.toArray()).filter((s) => s.isCurrent).map((s) => s.id)).toEqual([sems[2].id]);
  });
  it('two devices create the same year and semester ids on their own (so sync merges them)', async () => {
    await ensureSchoolYear();
    const g = guessYear();
    expect((await db.schoolYears.toArray()).map((y) => y.id)).toEqual([yearId(g.label)]);
    expect((await db.semesters.toArray()).map((s) => s.id).sort()).toEqual([1, 2, 3].map((i) => semesterId(g.label, i as 1 | 2 | 3)).sort());
  });
  it('moves an old random-id year onto the fixed ids and keeps every tap in its semester', async () => {
    await saveMany('schoolYears', [{ id: 'OLDYEAR', label: '2026-2027' } as never]);
    await saveMany('semesters', [1, 2, 3].map((i) => ({ id: 'OLDSEM' + i, yearId: 'OLDYEAR', index: i, name: i === 2 ? 'Winter' : '', isCurrent: i === 2 }) as never));
    await saveMany('assessmentEvents', [{ id: 'e1', studentId: 's', classId: 'c', semesterId: 'OLDSEM2', category: 'behavior', value: -1, kind: 'tap', date: '2027-01-10' } as never]);
    await saveMany('gradedItems', [{ id: 'g1', classId: 'c', semesterId: 'OLDSEM1', type: 'test', title: 'T1', date: '2026-11-01' } as never]);
    await ensureSchoolYear();
    const live = (await db.schoolYears.toArray()).filter((y) => !y.deleted);
    expect(live.map((y) => y.id)).toEqual(['year_2026-2027']);
    const sems = (await db.semesters.toArray()).filter((s) => !s.deleted);
    expect(sems.map((s) => s.id).sort()).toEqual(['sem_2026-2027_1', 'sem_2026-2027_2', 'sem_2026-2027_3']);
    expect(sems.find((s) => s.isCurrent)?.id).toBe('sem_2026-2027_2');
    expect(sems.find((s) => s.index === 2)?.name).toBe('Winter');
    expect((await db.assessmentEvents.get('e1'))!.semesterId).toBe('sem_2026-2027_2');
    expect((await db.gradedItems.get('g1'))!.semesterId).toBe('sem_2026-2027_1');
    await ensureSchoolYear(); // running again changes nothing
    expect((await db.schoolYears.toArray()).filter((y) => !y.deleted)).toHaveLength(1);
  });
  it('guesses the Algerian school year', () => {
    expect(guessYear(new Date(2026, 11, 13))).toEqual({ label: '2026-2027', sem: 1 });
    expect(guessYear(new Date(2027, 1, 1))).toEqual({ label: '2026-2027', sem: 2 });
    expect(guessYear(new Date(2027, 4, 1))).toEqual({ label: '2026-2027', sem: 3 });
  });
});
