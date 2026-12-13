import { describe, it, expect } from 'vitest';
import { place, unassign, resize, autofill, clean, seatIndex, seatPos, defaultTables, tableNumber, tablesOf } from '../src/lib/domain/seating';

describe('seating', () => {
  const s0 = [{ index: 0, studentId: 'a' }, { index: 1, studentId: 'b' }];
  it('places from the tray onto an empty seat', () => {
    expect(place(s0, 'c', 5)).toEqual([...s0, { index: 5, studentId: 'c' }]);
  });
  it('moves a seated student to an empty seat', () => {
    expect(place(s0, 'a', 3)).toEqual([{ index: 1, studentId: 'b' }, { index: 3, studentId: 'a' }]);
  });
  it('swaps two seated students', () => {
    expect(place(s0, 'a', 1)).toEqual([{ index: 0, studentId: 'b' }, { index: 1, studentId: 'a' }]);
  });
  it('dropping a tray student on a taken seat sends the occupant to the tray', () => {
    expect(place(s0, 'c', 0)).toEqual([{ index: 0, studentId: 'c' }, { index: 1, studentId: 'b' }]);
  });
  it('a student is never on two seats', () => {
    let s = s0;
    for (const [id, i] of [['a', 4], ['b', 4], ['a', 1], ['c', 1], ['a', 0]] as const) s = place(s, id, i);
    const ids = s.map((x) => x.studentId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(s.map((x) => x.index)).size).toBe(s.length);
  });
  it('unassign returns to tray', () => { expect(unassign(s0, 'a')).toEqual([{ index: 1, studentId: 'b' }]); });
  it('resize keeps row/column and drops what no longer fits', () => {
    const s = [{ index: 0, studentId: 'a' }, { index: 5, studentId: 'b' }, { index: 11, studentId: 'c' }]; // 4 cols: (0,0) (1,1) (2,3)
    expect(resize(s, 4, 3, 3)).toEqual([{ index: 0, studentId: 'a' }, { index: 4, studentId: 'b' }]);
    expect(resize(s, 4, 3, 6)).toEqual([{ index: 0, studentId: 'a' }, { index: 7, studentId: 'b' }, { index: 15, studentId: 'c' }]);
  });
  it('autofill seats the tray front row first and stops when full', () => {
    expect(autofill([{ index: 1, studentId: 'a' }], ['a', 'b', 'c', 'd'], 1, 3)).toEqual([
      { index: 0, studentId: 'b' }, { index: 1, studentId: 'a' }, { index: 2, studentId: 'c' }]);
  });
  it('clean drops students who left', () => {
    expect(clean(s0, new Set(['b']), 4)).toEqual([{ index: 1, studentId: 'b' }]);
  });
});

describe('tables of two', () => {
  it('seat index and position round-trip', () => {
    const cols = 12; // 6 tables per row
    for (let i = 0; i < 48; i++) { const p = seatPos(cols, i); expect(seatIndex(cols, p.row, p.table, p.side)).toBe(i); }
    expect(seatPos(cols, 13)).toEqual({ row: 1, table: 0, side: 1 });
    expect(tableNumber(cols, 1, 0)).toBe(7);
    expect(tablesOf(12)).toBe(6);
  });
  it('default tables per row for usual class sizes (4 rows)', () => {
    expect([40, 47, 48, 50].map((n) => defaultTables(n))).toEqual([5, 6, 6, 7]);
  });
  it('47 students in 4 rows x 6 tables: everyone seated, one table has a single student', () => {
    const roster = Array.from({ length: 47 }, (_, i) => 's' + i);
    const s = autofill([], roster, 4, 12);
    expect(s.length).toBe(47);
    expect(s.at(-1)).toEqual({ index: seatIndex(12, 3, 5, 0), studentId: 's46' });
  });
  it('swap between two tables keeps each on the other\'s exact seat', () => {
    const a = seatIndex(12, 0, 1, 0), b = seatIndex(12, 2, 4, 1);
    const s = place([{ index: a, studentId: 'x' }, { index: b, studentId: 'y' }], 'x', b);
    expect(s).toEqual([{ index: a, studentId: 'y' }, { index: b, studentId: 'x' }]);
  });
  it('adding or removing tables keeps every student at the same table and side', () => {
    const s = [{ index: seatIndex(12, 1, 2, 1), studentId: 'a' }, { index: seatIndex(12, 3, 5, 0), studentId: 'b' }];
    const more = resize(s, 12, 4, 14);
    expect(more.map((x) => seatPos(14, x.index))).toEqual([{ row: 1, table: 2, side: 1 }, { row: 3, table: 5, side: 0 }]);
    expect(resize(s, 12, 4, 10)).toEqual([{ index: seatIndex(10, 1, 2, 1), studentId: 'a' }]); // table 6 removed
  });
});
