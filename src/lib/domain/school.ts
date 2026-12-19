import { db, HIGH_SCHOOL_TABLES, SHARED_TABLES } from '../db/db';
import { moveToTrash, restoreTrash } from './trash';
import { save, saveMany, patch, softDelete, restore } from '../db/repo';
import type { SchoolClass, Group, Student, Level } from '../db/types';
import { maxOrder, planMissingOrders, planReorder, planMove } from './studentOrder';

export async function createClass(input: Pick<SchoolClass, 'name' | 'level' | 'stream' | 'weeklyHours'> & Partial<Pick<SchoolClass, 'color' | 'subject' | 'notes'>>, groupNames: string[] = []) {
  const c = await save<SchoolClass>('classes', input);
  if (groupNames.length) await saveMany<Group>('groups', groupNames.map((name) => ({ classId: c.id, name })));
  return c;
}

export const updateClass = (id: string, ch: Partial<SchoolClass>) => patch<SchoolClass>('classes', id, ch);

/**
 * Delete a whole class with everything in it (groups, students and their data, tests, timetable, seating,
 * calendar) to Recently deleted. Returns an undo function that restores exactly what was deleted.
 */
export async function deleteClass(id: string): Promise<() => Promise<void>> {
  const item = await moveToTrash({ kind: 'class', classId: id });
  return async () => { if (item) await restoreTrash(item.id); };
}

export async function addGroup(classId: string, name: string) {
  return save<Group>('groups', { classId, name });
}
export const renameGroup = (id: string, name: string) => patch<Group>('groups', id, { name });

/** Delete a group; its students stay in the class without a group. */
export async function deleteGroup(id: string): Promise<() => Promise<void>> {
  const studs = (await db.students.where('groupId').equals(id).toArray()).filter((s) => !s.deleted).map((s) => s.id);
  for (const s of studs) await patch<Student>('students', s, { groupId: undefined });
  await softDelete('groups', [id]);
  return async () => {
    await restore('groups', [id]);
    for (const s of studs) await patch<Student>('students', s, { groupId: id });
  };
}

/**
 * Highest list order among the class's LIVE students. After "Delete all students" a new list starts again at 1;
 * a restore from Recently deleted renumbers its students at the end if their numbers are taken (domain/trash.ts).
 */
async function classMaxOrder(classId: string): Promise<number> {
  return maxOrder((await db.students.where('classId').equals(classId).toArray()).filter((s) => !s.deleted));
}

/**
 * Add students in the given order. They are APPENDED to the class list: order = current max + 1, +2...
 * (a manual "Add student" is a one-name call, so it goes to the end too).
 */
export async function addStudents(classId: string, names: string[], groupId?: string, firstOrder?: number) {
  const start = firstOrder ?? (await classMaxOrder(classId)) + 1;
  return saveMany<Student>('students', names.map((name, i) => ({ classId, groupId, name, notes: '', active: true, order: start + i })));
}

/** Edit a student. Moving it to another class puts it at the end of that class's list. */
export async function updateStudent(id: string, ch: Partial<Student>) {
  if (ch.classId) {
    const cur = await db.students.get(id);
    if (cur && cur.classId !== ch.classId && ch.order === undefined) ch = { ...ch, order: (await classMaxOrder(ch.classId)) + 1 };
  }
  return patch<Student>('students', id, ch);
}

/** Save `{ id, order }` pairs in one transaction (through repo → outbox → sync). */
async function saveOrders(updates: { id: string; order: number }[]) {
  if (!updates.length) return;
  const rows = await db.students.bulkGet(updates.map((u) => u.id));
  const full = rows.flatMap((r, i) => (r ? [{ ...r, order: updates[i].order }] : []));
  await saveMany<Student>('students', full);
}

/**
 * One-time numbering of students that have no `order` yet (data or backups from before Phase 4).
 * Never changes a student that already has one. Safe to call often: does nothing when all are numbered.
 */
export async function ensureStudentOrder(): Promise<number> {
  const all = (await db.students.toArray()).filter((s) => !s.deleted);
  const plan = planMissingOrders(all);
  await saveOrders(plan);
  return plan.length;
}

/**
 * Re-paste an updated list into a class: matching students take the pasted order, students missing
 * from the paste follow, unmatched names are added as new students at the end. Nothing is deleted.
 * Returns an undo function.
 */
export async function reorderFromPaste(classId: string, names: string[], groupId?: string) {
  const existing = (await db.students.where('classId').equals(classId).toArray()).filter((s) => !s.deleted);
  const before = existing.map((s) => ({ id: s.id, order: s.order }));
  const plan = planReorder(existing, names);
  await saveOrders(plan.updates);
  // New students go after everything (deleted rows included, so numbers never collide).
  const start = Math.max(plan.firstNewOrder, (await classMaxOrder(classId)) + 1);
  const added = plan.newNames.length ? await addStudents(classId, plan.newNames, groupId, start) : [];
  return {
    ...plan, added,
    undo: async () => {
      if (added.length) await softDelete('students', added.map((s) => s.id));
      const changed = new Set(plan.updates.map((u) => u.id));
      await saveOrders(before.filter((b) => changed.has(b.id) && typeof b.order === 'number') as { id: string; order: number }[]);
    }
  };
}

/** Move a student one place up (-1) or down (+1) in its class list (swaps with the neighbour). */
export async function moveStudent(id: string, delta: -1 | 1) {
  const s = await db.students.get(id);
  if (!s) return;
  const cls = (await db.students.where('classId').equals(s.classId).toArray()).filter((x) => !x.deleted);
  await saveOrders(planMove(cls, id, delta));
}

/** Delete one student (with their data and seat) to Recently deleted. Returns undo. */
export async function deleteStudent(id: string): Promise<() => Promise<void>> {
  const s = await db.students.get(id);
  const item = s ? await moveToTrash({ kind: 'students', classId: s.classId, studentIds: [id] }) : null;
  return async () => { if (item) await restoreTrash(item.id); };
}

/**
 * "Replace existing students" (paste): the class's current students go to Recently deleted and the pasted
 * names are added from order 1, in ONE transaction. Undo removes the new students and restores the old ones.
 */
export async function replaceStudents(classId: string, names: string[], groupId?: string) {
  const tables = [...HIGH_SCHOOL_TABLES.map((t) => db.table(t)), ...SHARED_TABLES.map((t) => db.table(t)), db.outbox];
  return db.transaction('rw', tables, async () => {
    const current = (await db.students.where('classId').equals(classId).toArray()).filter((s) => !s.deleted).map((s) => s.id);
    const item = current.length ? await moveToTrash({ kind: 'students', classId, studentIds: current }) : null;
    const added = await addStudents(classId, names, groupId, 1);
    return {
      item, added,
      undo: async () => {
        await db.transaction('rw', tables, async () => {
          await softDelete('students', added.map((s) => s.id));
          if (item) await restoreTrash(item.id);
        });
      }
    };
  });
}
