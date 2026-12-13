import { save, patch, softDelete, restore } from '../db/repo';
import type { TimetableSlot } from '../db/types';

export const addSlot = (s: Omit<TimetableSlot, 'id' | 'createdAt' | 'updatedAt'>) => save<TimetableSlot>('timetableSlots', s);
export const updateSlot = (id: string, ch: Partial<TimetableSlot>) => patch<TimetableSlot>('timetableSlots', id, ch);
export async function deleteSlot(id: string) { await softDelete('timetableSlots', [id]); return () => restore('timetableSlots', [id]); }

/** Slots for a weekday (0 = Sunday), sorted by start time. */
export function slotsForDay<T extends Pick<TimetableSlot, 'day' | 'start'>>(slots: T[], day: number): T[] {
  return slots.filter((s) => s.day === day).sort((a, b) => a.start.localeCompare(b.start));
}

/** "08:00" < "09:30" check; returns true when start is before end. */
export const validRange = (start: string, end: string) => /^\d\d:\d\d$/.test(start) && /^\d\d:\d\d$/.test(end) && start < end;
