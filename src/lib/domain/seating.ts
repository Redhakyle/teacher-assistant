import { save, patch, softDelete, restore } from '../db/repo';
import type { SeatingLayout } from '../db/types';

export type Seats = SeatingLayout['seats'];
export const MAX_DIM = 10;

/*
 * The room is rows of tables, and every table has 2 seats.
 * A layout keeps `cols` = seat columns = 2 x tables per row, so seat index = row * cols + table * 2 + side.
 * Side 0 is the table's first seat in reading order: left in English, right in Arabic (the chart mirrors).
 */
export const DEFAULT_ROWS = 4;
export const tablesOf = (cols: number) => Math.ceil(cols / 2);
export const seatIndex = (cols: number, row: number, table: number, side: 0 | 1) => row * cols + table * 2 + side;
export function seatPos(cols: number, index: number) {
  const c = index % cols;
  return { row: Math.floor(index / cols), table: Math.floor(c / 2), side: (c % 2) as 0 | 1 };
}
/** Tables per row needed to seat `students` in `rows` rows of 2-seat tables (40-50 students in 4 rows gives 5-7). */
export const defaultTables = (students: number, rows = DEFAULT_ROWS) => Math.min(MAX_DIM, Math.max(1, Math.ceil(students / (rows * 2))));
/** Number shown on a table: counted along each row, front row first. */
export const tableNumber = (cols: number, row: number, table: number) => row * tablesOf(cols) + table + 1;

/**
 * Put a student on a seat. If the seat is taken, the two students swap
 * (the other one goes to the first student's old seat, or back to the tray if they came from the tray).
 */
export function place(seats: Seats, studentId: string, index: number): Seats {
  const from = seats.find((s) => s.studentId === studentId)?.index;
  if (from === index) return seats;
  const occupant = seats.find((s) => s.index === index)?.studentId;
  const out = seats.filter((s) => s.studentId !== studentId && s.index !== index);
  out.push({ index, studentId });
  if (occupant && from !== undefined) out.push({ index: from, studentId: occupant });
  return out.sort((a, b) => a.index - b.index);
}
export const unassign = (seats: Seats, studentId: string): Seats => seats.filter((s) => s.studentId !== studentId);

/** Change the grid size, keeping every student at the same row and column; anyone who no longer fits goes to the tray. */
export function resize(seats: Seats, oldCols: number, rows: number, cols: number): Seats {
  return seats
    .map((s) => ({ r: Math.floor(s.index / oldCols), c: s.index % oldCols, studentId: s.studentId }))
    .filter((p) => p.r < rows && p.c < cols)
    .map((p) => ({ index: p.r * cols + p.c, studentId: p.studentId }))
    .sort((a, b) => a.index - b.index);
}

/** Seat everyone still in the tray, in list order, into the empty seats front row first. */
export function autofill(seats: Seats, roster: string[], rows: number, cols: number): Seats {
  const taken = new Set(seats.map((s) => s.index));
  const seated = new Set(seats.map((s) => s.studentId));
  const free = Array.from({ length: rows * cols }, (_, i) => i).filter((i) => !taken.has(i));
  const out = [...seats];
  for (const id of roster.filter((r) => !seated.has(r))) {
    const i = free.shift();
    if (i === undefined) break;
    out.push({ index: i, studentId: id });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Drop seats of students who left the class (or the layout's group). */
export const clean = (seats: Seats, roster: Set<string>, size: number): Seats => seats.filter((s) => roster.has(s.studentId) && s.index < size);

export const createLayout = (l: Omit<SeatingLayout, 'id' | 'createdAt' | 'updatedAt'>) => save<SeatingLayout>('seatingLayouts', l);
export const updateLayout = (id: string, ch: Partial<SeatingLayout>) => patch<SeatingLayout>('seatingLayouts', id, ch);
export async function deleteLayout(id: string) { await softDelete('seatingLayouts', [id]); return () => restore('seatingLayouts', [id]); }
