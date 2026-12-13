import { db } from '../db/db';
import { save, saveMany, patch, softDelete, restore } from '../db/repo';
import type { SchoolClass, Group, Student, Level } from '../db/types';

export async function createClass(input: { name: string; level: Level; stream: string; weeklyHours: number }, groupNames: string[] = []) {
  const c = await save<SchoolClass>('classes', input);
  if (groupNames.length) await saveMany<Group>('groups', groupNames.map((name) => ({ classId: c.id, name })));
  return c;
}

export const updateClass = (id: string, ch: Partial<SchoolClass>) => patch<SchoolClass>('classes', id, ch);

/**
 * Soft-delete a class with its groups and students. Returns an undo function
 * that restores exactly what was deleted.
 */
export async function deleteClass(id: string): Promise<() => Promise<void>> {
  const groups = (await db.groups.where('classId').equals(id).toArray()).filter((g) => !g.deleted).map((g) => g.id);
  const students = (await db.students.where('classId').equals(id).toArray()).filter((s) => !s.deleted).map((s) => s.id);
  await softDelete('students', students);
  await softDelete('groups', groups);
  await softDelete('classes', [id]);
  return async () => {
    await restore('classes', [id]);
    await restore('groups', groups);
    await restore('students', students);
  };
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

export async function addStudents(classId: string, names: string[], groupId?: string) {
  return saveMany<Student>('students', names.map((name) => ({ classId, groupId, name, notes: '', active: true })));
}
export const updateStudent = (id: string, ch: Partial<Student>) => patch<Student>('students', id, ch);

export async function deleteStudent(id: string): Promise<() => Promise<void>> {
  await softDelete('students', [id]);
  return () => restore('students', [id]);
}
