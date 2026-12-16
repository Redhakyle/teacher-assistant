import { db } from '../db/db';
import { save, patch, softDelete, restore } from '../db/repo';
import type { GradedItem, GradeEntry, CalendarItem } from '../db/types';

/**
 * Tests, exams and projects. Each mark is recorded and shown on its own (out of 20).
 * Nothing here ever combines them with continuous assessment into a final mark.
 */
export type GradeType = GradedItem['type'];
export const GRADE_TYPES: GradeType[] = ['test', 'exam', 'project'];

/**
 * Parse a typed mark: accepts "12", "12.5", "12,5". '' -> undefined (not recorded). Invalid -> NaN.
 * `max` is the item's highest mark (20 unless the item says otherwise).
 */
export function parseMark(input: string, max = 20): number | undefined {
  const s = input.trim().replace(',', '.').replace(/\.$/, ''); // "14." means 14
  if (s === '') return undefined;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return NaN;
  const n = Number(s);
  return n >= 0 && n <= max ? n : NaN;
}

/** Highest mark of an item (items made before results import have none: 20). */
export const itemMax = (item: Pick<GradedItem, 'max'> | undefined) => (item?.max && item.max > 0 ? item.max : 20);

export interface MarkStats { recorded: number; absent: number; avg: number | null; max: number | null; min: number | null }
export function markStats(entries: Pick<GradeEntry, 'mark' | 'absent'>[]): MarkStats {
  const marks = entries.filter((e) => !e.absent && typeof e.mark === 'number').map((e) => e.mark as number);
  const absent = entries.filter((e) => e.absent).length;
  if (!marks.length) return { recorded: 0, absent, avg: null, max: null, min: null };
  return {
    recorded: marks.length, absent,
    avg: Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 100) / 100,
    max: Math.max(...marks), min: Math.min(...marks)
  };
}

/** Deterministic id: one entry per student per item (two devices editing converge, last write wins). */
export const entryId = (itemId: string, studentId: string) => `grade_${itemId}_${studentId}`;

export async function createItem(input: Omit<GradedItem, 'id' | 'createdAt' | 'updatedAt'>, addToCalendar: boolean) {
  const item = await save<GradedItem>('gradedItems', input);
  if (addToCalendar) {
    await save<CalendarItem>('calendarItems', {
      type: input.type === 'project' ? 'deadline' : input.type, title: input.title, date: input.date,
      classId: input.classId, notifyBefore: ['day'], sourceItemId: item.id
    });
  }
  return item;
}

export async function updateItem(id: string, ch: Partial<GradedItem>) {
  await patch<GradedItem>('gradedItems', id, ch);
  // Keep the linked calendar item in step (title/date).
  const cal = (await db.calendarItems.toArray()).find((c) => c.sourceItemId === id && !c.deleted);
  if (cal && (ch.title || ch.date)) await patch<CalendarItem>('calendarItems', cal.id, { ...(ch.title ? { title: ch.title } : {}), ...(ch.date ? { date: ch.date } : {}) });
}

/** Soft-delete an item, its marks and its calendar item; returns undo. */
export async function deleteItem(id: string): Promise<() => Promise<void>> {
  const entries = (await db.gradeEntries.where('itemId').equals(id).toArray()).filter((e) => !e.deleted).map((e) => e.id);
  const cals = (await db.calendarItems.toArray()).filter((c) => c.sourceItemId === id && !c.deleted).map((c) => c.id);
  await softDelete('gradeEntries', entries);
  await softDelete('calendarItems', cals);
  await softDelete('gradedItems', [id]);
  return async () => {
    await restore('gradedItems', [id]);
    await restore('gradeEntries', entries);
    await restore('calendarItems', cals);
  };
}

export async function setMark(itemId: string, studentId: string, mark: number | undefined, absent = false) {
  const id = entryId(itemId, studentId);
  const prev = await db.gradeEntries.get(id);
  await save<GradeEntry>('gradeEntries', { id, itemId, studentId, mark: absent ? undefined : mark, absent, createdAt: prev?.createdAt, deleted: 0 });
}
