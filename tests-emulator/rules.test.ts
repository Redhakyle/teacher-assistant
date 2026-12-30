// Security rules test. Runs against the Firestore emulator: npm run test:emulator
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, deleteDoc, serverTimestamp, updateDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;
const student = (over: Record<string, unknown> = {}) => ({ id: 's1', classId: 'c1', name: 'Amina', notes: '', active: true, createdAt: 1, updatedAt: 10, deleted: 0, _serverAt: serverTimestamp(), ...over });

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-teacher-assistant', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

describe('firestore.rules', () => {
  it('the owner can write and read their own records', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    await assertSucceeds(setDoc(doc(me, 'users/teacher/students/s1'), student()));
    await assertSucceeds(getDoc(doc(me, 'users/teacher/students/s1')));
  });

  it('another account can neither read nor write them', async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext('teacher').firestore(), 'users/teacher/students/s1'), student()));
    const other = env.authenticatedContext('someone-else').firestore();
    await assertFails(getDoc(doc(other, 'users/teacher/students/s1')));
    await assertFails(setDoc(doc(other, 'users/teacher/students/s2'), student({ id: 's2' })));
    await assertFails(updateDoc(doc(other, 'users/teacher/students/s1'), { name: 'X', updatedAt: 99, _serverAt: serverTimestamp() }));
  });

  it('signed-out visitors get nothing', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'users/teacher/students/s1')));
    await assertFails(setDoc(doc(anon, 'users/teacher/students/s1'), student()));
  });

  it('everything outside users/{uid} is denied, even to a signed-in user', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    await assertFails(setDoc(doc(me, 'public/x'), { a: 1 }));
    await assertFails(getDoc(doc(me, 'public/x')));
    await assertFails(setDoc(doc(me, 'users/teacher/unknownTable/x'), student({ id: 'x' })));
  });

  it('an older copy can never replace a newer one (last-write-wins on the server)', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    const ref = doc(me, 'users/teacher/students/s1');
    await assertSucceeds(setDoc(ref, student({ updatedAt: 10 })));
    await assertSucceeds(setDoc(ref, student({ updatedAt: 20, name: 'Amina B.' })));
    await assertFails(setDoc(ref, student({ updatedAt: 15, name: 'old offline edit' })));
  });

  it('records are never hard-deleted', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    await assertSucceeds(setDoc(doc(me, 'users/teacher/students/s1'), student()));
    await assertFails(deleteDoc(doc(me, 'users/teacher/students/s1')));
  });

  it('basic validation: id must match, text has length limits, server time is required', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    await assertFails(setDoc(doc(me, 'users/teacher/students/s1'), student({ id: 'other' })));
    await assertFails(setDoc(doc(me, 'users/teacher/students/s1'), student({ name: 'x'.repeat(121) })));
    await assertFails(setDoc(doc(me, 'users/teacher/students/s1'), student({ updatedAt: 'yesterday' })));
    await assertFails(setDoc(doc(me, 'users/teacher/students/s1'), student({ deleted: 5 })));
    await assertFails(setDoc(doc(me, 'users/teacher/students/s1'), student({ _serverAt: 123 })));
    await assertSucceeds(setDoc(doc(me, 'users/teacher/settings/app'), { id: 'app', language: 'ar', updatedAt: 1, _serverAt: serverTimestamp() }));
    await assertFails(setDoc(doc(me, 'users/teacher/settings/other'), { id: 'other', updatedAt: 1, _serverAt: serverTimestamp() }));
  });

  it('Recently deleted: trash items and soft-deleted rows tagged with trashId sync', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    const item = {
      id: 't1', kind: 'students', classId: 'c1', label: '2AS', names: ['Amina'], studentIds: ['s1'],
      counts: { students: 1, attendance: 3, events: 2, marks: 1, caBases: 0, seats: 1 }, seats: [{ layoutId: 'l1', index: 0, studentId: 's1' }],
      deletedAt: 10, createdAt: 10, updatedAt: 10, deleted: 0, _serverAt: serverTimestamp()
    };
    await assertSucceeds(setDoc(doc(me, 'users/teacher/trash/t1'), item));
    await assertSucceeds(setDoc(doc(me, 'users/teacher/students/s1'), student({ deleted: 1, trashId: 't1' })));
    await assertFails(setDoc(doc(me, 'users/teacher/trash/t2'), { ...item, id: 't2', label: 'x'.repeat(81) }));
    await assertFails(deleteDoc(doc(me, 'users/teacher/trash/t1')));
  });

  it('Update 6: classes, VIP and timetable sessions belong to the signed-in teacher only', async () => {
    const me = env.authenticatedContext('teacher').firestore();
    const other = env.authenticatedContext('someone-else').firestore();
    const anon = env.unauthenticatedContext().firestore();
    const base = { createdAt: 1, updatedAt: 10, deleted: 0, _serverAt: serverTimestamp() };
    const cls = { id: 'c1', name: '1AS', level: 1, stream: 'Sci', weeklyHours: 3, color: '#0072B2', ...base };
    const vip = { id: 'p1', name: 'Rania', kind: 'individual', hourlyRate: 1500, color: '#E69F00', ...base };
    const ses = { id: 'x1', classId: 'c1', weekday: 0, startMin: 480, endMin: 540, recurrence: { type: 'weekly', startDate: '2026-12-27' },
      exceptions: { '2027-01-03': { cancelled: true } }, ...base };
    for (const [path, d] of [['classes/c1', cls], ['privateStudents/p1', vip], ['timetableSessions/x1', ses]] as const) {
      await assertSucceeds(setDoc(doc(me, `users/teacher/${path}`), d));
      await assertSucceeds(getDoc(doc(me, `users/teacher/${path}`)));
      await assertFails(getDoc(doc(other, `users/teacher/${path}`)));
      await assertFails(getDoc(doc(anon, `users/teacher/${path}`)));
      await assertFails(setDoc(doc(other, `users/teacher/${path}`), { ...d, updatedAt: 99 }));
      await assertFails(setDoc(doc(anon, `users/teacher/${path}`), { ...d, updatedAt: 99 }));
    }
    const tpl = { id: 'l1', name: 'Reading lesson', stages: [{ id: 'a', name: 'Warm-up', minutes: 5, color: '#0072B2', icon: 'clock' }], ...base };
    await assertSucceeds(setDoc(doc(me, 'users/teacher/lessonTemplates/l1'), tpl));
    await assertFails(getDoc(doc(other, 'users/teacher/lessonTemplates/l1')));
    await assertFails(setDoc(doc(other, 'users/teacher/lessonTemplates/l1'), { ...tpl, updatedAt: 99 }));
    await assertFails(setDoc(doc(me, 'users/teacher/classes/c2'), { ...cls, id: 'c2', color: '#0072B2FF00' })); // color too long
  });
});
