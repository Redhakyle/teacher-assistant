import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { createClass, addStudents, updateStudent, ensureStudentOrder, reorderFromPaste, moveStudent } from '../src/lib/domain/school';
import { saveMany } from '../src/lib/db/repo';
import { getListOrder, sortStudents, parseClassList, planMissingOrders, planReorder, planMove } from '../src/lib/domain/studentOrder';
import { parseDisplay } from '../src/lib/stores/display';
import { createBackup, parseBackup, restoreBackup } from '../src/lib/backup/backup';
import type { Student } from '../src/lib/db/types';

beforeEach(() => { _setDb(new TeacherDB('o-' + Math.random())); });

const PASTED = ['Yacine Haddad', 'Amina Kaci', 'محمد الأمين', 'Zineb Ait', 'Bilal Saadi', 'أحمد بن علي', 'Ébène Martin', 'Chahinez Lounis'];
const st = (id: string, name: string, order?: number, createdAt = 1, classId = 'c'): Student =>
  ({ id, name, order, createdAt, updatedAt: 1, classId, notes: '', active: true });
const names = (l: { name: string }[]) => l.map((s) => s.name);
const inClass = async (classId: string) => getListOrder((await db.students.where('classId').equals(classId).toArray()).filter((s) => !s.deleted));

describe('sortStudents / getListOrder', () => {
  const list = PASTED.map((n, i) => st('s' + i, n, i + 1));
  const shuffled = [list[5], list[2], list[7], list[0], list[3], list[1], list[6], list[4]];
  it('list mode = the order field, never array order or name', () => {
    expect(names(getListOrder(shuffled))).toEqual(PASTED);
    expect(names(sortStudents(shuffled, 'list'))).toEqual(PASTED);
  });
  it('A→Z is accent-insensitive, Z→A is its reverse; neither changes order fields', () => {
    const az = names(sortStudents(shuffled, 'az', 'en'));
    expect(az.indexOf('Ébène Martin')).toBeLessThan(az.indexOf('Yacine Haddad'));
    expect(az.indexOf('Bilal Saadi')).toBeLessThan(az.indexOf('Chahinez Lounis'));
    expect(az.indexOf('Chahinez Lounis')).toBeLessThan(az.indexOf('Ébène Martin'));
    expect(names(sortStudents(shuffled, 'za', 'en'))).toEqual([...az].reverse());
    expect(shuffled.map((s) => s.order)).toEqual([6, 3, 8, 1, 4, 2, 7, 5]);
  });
  it('Arabic names sort among themselves; numbers sort numerically', () => {
    const ar = names(sortStudents([st('a', 'يوسف'), st('b', 'أحمد'), st('c', 'محمد')], 'az', 'ar'));
    expect(ar).toEqual(['أحمد', 'محمد', 'يوسف']);
    expect(names(sortStudents([st('a', 'Student 10'), st('b', 'Student 2')], 'az'))).toEqual(['Student 2', 'Student 10']);
  });
  it('same names keep list order in both directions', () => {
    const two = [st('b', 'Sara', 2), st('a', 'Sara', 1)];
    expect(sortStudents(two, 'az').map((s) => s.id)).toEqual(['a', 'b']);
    expect(sortStudents(two, 'za').map((s) => s.id)).toEqual(['a', 'b']);
  });
});

describe('parseClassList', () => {
  it('keeps pasted order and duplicates, trims, skips blank lines', () => {
    const r = parseClassList('  Yacine Haddad \n\nAmina Kaci\nYacine  Haddad\n   \n');
    expect(r.names).toEqual(['Yacine Haddad', 'Amina Kaci', 'Yacine Haddad']);
    expect(r.duplicates).toEqual(['Yacine Haddad']);
    expect(r.repeated).toEqual(['Yacine Haddad']);
    expect(r.numbersRemoved).toBe(false);
  });
  it('removes row numbers only when EVERY line has one', () => {
    const all = parseClassList('1. Sara\n2) Omar\n3 - Lina\n4\tNour\n١٢. محمد');
    expect(all.names).toEqual(['Sara', 'Omar', 'Lina', 'Nour', 'محمد']);
    expect(all.numbersRemoved).toBe(true);
    const some = parseClassList('1. Sara\nOmar');
    expect(some.names).toEqual(['1. Sara', 'Omar']);
    expect(some.numbersRemoved).toBe(false);
  });
  it('takes the name column from tab / semicolon / comma separated rows', () => {
    expect(parseClassList('1\tSara Benali\t2000\n2\tOmar Kaci\t2001').names).toEqual(['Sara Benali', 'Omar Kaci']);
    expect(parseClassList('Sara Benali;A\nOmar Kaci;B').names).toEqual(['Sara Benali', 'Omar Kaci']);
    expect(parseClassList('Sara Benali,A\nOmar Kaci,B').names).toEqual(['Sara Benali', 'Omar Kaci']);
  });
  it('flags names already in the class as duplicates but keeps them', () => {
    const r = parseClassList('Sara\nOmar', ['sara']);
    expect(r.names).toEqual(['Sara', 'Omar']);
    expect(r.duplicates).toEqual(['Sara']);
  });
});

describe('plans', () => {
  it('missing orders: a fresh class is numbered by name (what the app showed); stragglers are appended oldest first', () => {
    const fresh = planMissingOrders([st('1', 'Omar', undefined, 5), st('2', 'Amina', undefined, 9), st('3', 'Lina', undefined, 1)]);
    expect(fresh).toEqual([{ id: '2', order: 1 }, { id: '3', order: 2 }, { id: '1', order: 3 }]);
    const mixed = planMissingOrders([st('1', 'Omar', 4), st('2', 'Zed', undefined, 9), st('3', 'Aya', undefined, 3)]);
    expect(mixed).toEqual([{ id: '3', order: 5 }, { id: '2', order: 6 }]);
    expect(planMissingOrders([st('1', 'Omar', 1)])).toEqual([]);
  });
  it('reorder: matched in pasted order, then the missing ones, then new names', () => {
    const ex = [st('a', 'Amina', 1), st('b', 'Bilal', 2), st('c', 'Chahinez', 3), st('d', 'Dalia', 4)];
    const p = planReorder(ex, ['dalia', 'Zed', 'Bilal']);
    expect(p.matched).toBe(2);
    expect(p.newNames).toEqual(['Zed']);
    expect(p.newIdx).toEqual([1]);
    expect(p.missing).toBe(2);
    expect(p.updates).toEqual([{ id: 'd', order: 1 }, { id: 'a', order: 3 }, { id: 'c', order: 4 }]);
    expect(p.firstNewOrder).toBe(5);
  });
  it('move swaps neighbours and stops at the edges', () => {
    const ex = [st('a', 'A', 1), st('b', 'B', 2)];
    expect(planMove(ex, 'a', 1)).toEqual([{ id: 'a', order: 2 }, { id: 'b', order: 1 }]);
    expect(planMove(ex, 'a', -1)).toEqual([]);
  });
});

describe('studentSort display setting', () => {
  it('defaults to list and rejects unknown values', () => {
    expect(parseDisplay(null).studentSort).toBe('list');
    expect(parseDisplay('{"studentSort":"az"}').studentSort).toBe('az');
    expect(parseDisplay('{"studentSort":"weird"}').studentSort).toBe('list');
    expect(parseDisplay('{"showAvatars":false}')).toEqual({ showAvatars: false, flipLists: false, studentSort: 'list' });
  });
});

describe('saving order', () => {
  it('pasted order survives saving and reloading; a second paste and a manual add append', async () => {
    const c = await createClass({ name: '2AS', level: 2, stream: '', weeklyHours: 4 });
    await addStudents(c.id, PASTED);
    expect(names(await inClass(c.id))).toEqual(PASTED);
    await addStudents(c.id, ['Zoé', 'Adam']);
    await addStudents(c.id, ['Manual One']);
    const l = await inClass(c.id);
    expect(names(l)).toEqual([...PASTED, 'Zoé', 'Adam', 'Manual One']);
    expect(l.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
  it('moving a student to another class puts it at the end there', async () => {
    const a = await createClass({ name: 'A', level: 1, stream: '', weeklyHours: 3 });
    const b = await createClass({ name: 'B', level: 1, stream: '', weeklyHours: 3 });
    const [s] = await addStudents(a.id, ['Sara']);
    await addStudents(b.id, ['Omar', 'Lina']);
    await updateStudent(s.id, { classId: b.id });
    expect(names(await inClass(b.id))).toEqual(['Omar', 'Lina', 'Sara']);
  });
  it('ensureStudentOrder numbers old students once and never touches numbered ones', async () => {
    await saveMany<Student>('students', [
      { id: 's1', classId: 'k', name: 'Omar', notes: '', active: true },
      { id: 's2', classId: 'k', name: 'Amina', notes: '', active: true }
    ]);
    expect(await ensureStudentOrder()).toBe(2);
    expect(names(await inClass('k'))).toEqual(['Amina', 'Omar']);
    const before = (await db.students.get('s1'))!.updatedAt;
    expect(await ensureStudentOrder()).toBe(0);
    expect((await db.students.get('s1'))!.updatedAt).toBe(before);
  });
  it('re-paste "Update order" reorders matches, keeps the missing, adds new names; undo restores', async () => {
    const c = await createClass({ name: 'X', level: 1, stream: '', weeklyHours: 3 });
    await addStudents(c.id, ['Amina', 'Bilal', 'Chahinez']);
    const r = await reorderFromPaste(c.id, ['Chahinez', 'New Kid', 'Amina']);
    expect(names(await inClass(c.id))).toEqual(['Chahinez', 'Amina', 'Bilal', 'New Kid']);
    await r.undo();
    expect(names(await inClass(c.id))).toEqual(['Amina', 'Bilal', 'Chahinez']);
  });
  it('move up/down swaps with the neighbour', async () => {
    const c = await createClass({ name: 'X', level: 1, stream: '', weeklyHours: 3 });
    const [a] = await addStudents(c.id, ['A', 'B', 'C']);
    await moveStudent(a.id, 1);
    expect(names(await inClass(c.id))).toEqual(['B', 'A', 'C']);
  });
  it('order goes into backups and restores; an old backup without order gets numbered on load', async () => {
    const c = await createClass({ name: 'X', level: 1, stream: '', weeklyHours: 3 });
    await addStudents(c.id, ['Zed', 'Amina']);
    const parsed = parseBackup(JSON.stringify(await createBackup('test')));
    if (!parsed.ok) throw new Error('backup did not parse');
    const b = parsed.backup;
    expect(b.tables.students!.map((s: any) => s.order)).toEqual(expect.arrayContaining([1, 2]));
    // Old backup: same rows without `order`.
    for (const s of b.tables.students as any[]) delete s.order;
    _setDb(new TeacherDB('o-' + Math.random()));
    await restoreBackup(b, 'replace');
    await ensureStudentOrder();
    expect(names(await inClass(c.id))).toEqual(['Amina', 'Zed']);
  });
});
