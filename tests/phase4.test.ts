import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { parseMark, markStats, createItem, setMark, deleteItem, entryId } from '../src/lib/domain/grades';
import { summarise, struggling, distribution, band, weeklyAttendance, averages } from '../src/lib/domain/dashboard';
import { slotsForDay, validRange } from '../src/lib/domain/timetable';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { all } from '../src/lib/db/repo';

describe('marks out of 20', () => {
  it('parses decimals with dot or comma, rejects out of range', () => {
    expect(parseMark('12')).toBe(12);
    expect(parseMark('12,5')).toBe(12.5);
    expect(parseMark(' 9.75 ')).toBe(9.75);
    expect(parseMark('')).toBeUndefined();
    expect(parseMark('20.')).toBe(20);
    expect(parseMark('20.5')).toBeNaN();
    expect(parseMark('21')).toBeNaN();
    expect(parseMark('-1')).toBeNaN();
    expect(parseMark('abc')).toBeNaN();
  });
  it('stats ignore empty and absent', () => {
    expect(markStats([{ mark: 10 }, { mark: 15.5 }, { mark: undefined }, { absent: true }])).toEqual({ recorded: 2, absent: 1, avg: 12.75, max: 15.5, min: 10 });
    expect(markStats([]).avg).toBeNull();
  });
});

describe('graded items storage', () => {
  beforeEach(() => { _setDb(new TeacherDB('g-' + Math.random())); });
  it('one entry per student per item, calendar item created and removed with undo', async () => {
    const it1 = await createItem({ classId: 'c', semesterId: 's', type: 'test', title: 'Test 1', date: '2026-12-20' }, true);
    await setMark(it1.id, 'st1', 12);
    await setMark(it1.id, 'st1', 14.5);
    await setMark(it1.id, 'st2', undefined, true);
    expect(await db.gradeEntries.count()).toBe(2);
    expect((await db.gradeEntries.get(entryId(it1.id, 'st1')))?.mark).toBe(14.5);
    expect((await all('calendarItems')).length).toBe(1);
    const undo = await deleteItem(it1.id);
    expect(await all('gradeEntries')).toHaveLength(0);
    expect(await all('calendarItems')).toHaveLength(0);
    await undo();
    expect(await all('gradeEntries')).toHaveLength(2);
  });
});

describe('dashboard', () => {
  const today = new Date(2026, 11, 13);
  const students = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const ev = (studentId: string, n: number, value: number, date = '2026-12-10', category: any = 'behavior') =>
    Array.from({ length: n }, () => ({ studentId, value, date, category }));
  it('flags struggling students with every reason', () => {
    const events = [...ev('a', 30, -1, '2026-12-10', 'behavior'), ...ev('a', 30, -1, '2026-12-10', 'participation'), ...ev('a', 30, -1, '2026-12-10', 'copybook'),
      ...ev('b', 6, -1, '2026-12-10'), ...ev('c', 6, -1, '2026-10-01')];
    const records = [
      ...['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06'].map((date, i) => ({ studentId: 'a', date, status: i < 2 ? 'absent' : 'present' as any }))
    ];
    const sum = summarise(students, events, records, DEFAULT_SETTINGS, today);
    const s = struggling(sum, DEFAULT_SETTINGS.thresholds);
    const a = s.find((x) => x.student.id === 'a')!;
    expect(a.reasons.map((r) => r.kind).sort()).toEqual(['att', 'ca', 'minus']); // 8/20, 60%, 90 minuses
    expect(s.find((x) => x.student.id === 'b')!.reasons.map((r) => r.kind)).toEqual(['minus']);
    expect(s.find((x) => x.student.id === 'c')).toBeUndefined(); // minuses older than 30 days
  });
  it('bands, distribution, averages, weekly attendance', () => {
    expect([band(16), band(15.9), band(10), band(9.9)]).toEqual(['excellent', 'good', 'average', 'struggling']);
    const sum = summarise(students, ev('a', 10, -1), [], DEFAULT_SETTINGS, today); // a: 16/20
    expect(distribution(sum)).toEqual({ excellent: 3, good: 0, average: 0, struggling: 0 });
    expect(averages(sum).ca).toBeCloseTo((16 + 20 + 20) / 3);
    const w = weeklyAttendance([
      { date: '2026-12-06', status: 'present' }, { date: '2026-12-07', status: 'absent' },
      { date: '2026-12-13', status: 'late' }, { date: '2026-12-13', status: 'present' }
    ]);
    expect(w).toEqual([{ week: '2026-12-06', rate: 50, sessions: 2 }, { week: '2026-12-13', rate: 100, sessions: 2 }]);
  });
});

describe('timetable', () => {
  it('sorts a day and validates ranges', () => {
    const s = [{ day: 0, start: '10:00' }, { day: 0, start: '08:00' }, { day: 1, start: '08:00' }];
    expect(slotsForDay(s, 0).map((x) => x.start)).toEqual(['08:00', '10:00']);
    expect(validRange('08:00', '09:00')).toBe(true);
    expect(validRange('09:00', '08:00')).toBe(false);
  });
});
