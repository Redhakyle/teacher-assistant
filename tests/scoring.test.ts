import { describe, it, expect } from 'vitest';
import { categoryScore, roundMark, tally, caMark } from '../src/lib/domain/scoring';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';

describe('scoring formula', () => {
  it('starts at full marks and each minus removes weight/maxPenalties', () => {
    expect(categoryScore(0, 4, 10)).toBe(4);
    expect(categoryScore(-1, 4, 10)).toBeCloseTo(3.6);
    expect(categoryScore(-10, 4, 10)).toBe(0);
    expect(categoryScore(-15, 4, 10)).toBe(0);
    expect(categoryScore(3, 4, 10)).toBe(4);
    expect(categoryScore(-0.5, 4, 10)).toBeCloseTo(3.8);
  });
  it('rounds the total', () => {
    expect(roundMark(17.26, '0.1')).toBeCloseTo(17.3);
    expect(roundMark(17.26, '0.25')).toBeCloseTo(17.25);
    expect(roundMark(17.26, '0.5')).toBeCloseTo(17.5);
    expect(roundMark(17.26, 'none')).toBe(17.26);
  });
  it('a student with no events has 20/20', () => {
    const m = caMark(tally([]), DEFAULT_SETTINGS);
    expect(m.total).toBe(20);
    expect(m.max).toBe(20);
  });
  it('tallies plus and minus counts', () => {
    const t = tally([
      { category: 'participation', value: 1 }, { category: 'participation', value: -1 },
      { category: 'behavior', value: -1 }, { category: 'attendance', value: -0.5 }
    ]);
    expect(t.participation).toEqual({ plus: 1, minus: 1, net: 0 });
    const m = caMark(t, DEFAULT_SETTINGS);
    expect(m.scores.behavior).toBeCloseTo(3.6);
    expect(m.total).toBeCloseTo(19.4);
  });
});

import 'fake-indexeddb/auto';
import { tallyWithAttendance, attendanceRate } from '../src/lib/domain/scoring';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { tap, undoEvent, setAttendance, markAllPresent, attendanceId } from '../src/lib/domain/assessment';

describe('attendance scoring', () => {
  const vals = DEFAULT_SETTINGS.attendanceValues;
  it('absent -1, late -0.5, justified 0, present 0', () => {
    const t = tallyWithAttendance([], [{ status: 'absent' }, { status: 'late' }, { status: 'justified' }, { status: 'present' }], vals);
    expect(t.attendance).toEqual({ plus: 0, minus: 2, net: -1.5 });
    expect(caMark(t, DEFAULT_SETTINGS).scores.attendance).toBeCloseTo(3.4);
  });
  it('uses the configured values', () => {
    const t = tallyWithAttendance([], [{ status: 'late' }], { absent: -2, late: -1, justified: 0 });
    expect(t.attendance.net).toBe(-1);
  });
  it('attendance rate counts present and late', () => {
    expect(attendanceRate([])).toBeNull();
    expect(attendanceRate([{ status: 'present' }, { status: 'late' }, { status: 'absent' }, { status: 'justified' }])).toBe(50);
  });
});

describe('taps and attendance storage', () => {
  const base = { studentId: 's1', classId: 'c1', semesterId: 'm1', date: '2026-12-13' };
  it('rapid taps are all kept, undo removes exactly one', async () => {
    _setDb(new TeacherDB('tap-' + Math.random()));
    const evs = await Promise.all(Array.from({ length: 30 }, (_, i) => tap({ ...base, category: 'participation', value: i % 3 ? 1 : -1 })));
    expect(new Set(evs.map((e) => e.id)).size).toBe(30);
    expect(await db.assessmentEvents.count()).toBe(30);
    await undoEvent(evs[0].id);
    const live = (await db.assessmentEvents.toArray()).filter((e) => !e.deleted);
    expect(live).toHaveLength(29);
    expect(tally(live).participation.net).toBe(20 - 9); // 20 pluses, 10 minuses, one minus undone
  });
  it('one attendance record per student per day; changing status replaces it', async () => {
    _setDb(new TeacherDB('att-' + Math.random()));
    await markAllPresent(['s1', 's2'], { classId: 'c1', semesterId: 'm1', date: base.date });
    expect(await setAttendance(base, 'absent')).toBe('present');
    await setAttendance(base, 'late');
    expect(await db.attendanceRecords.count()).toBe(2);
    expect((await db.attendanceRecords.get(attendanceId('s1', base.date)))?.status).toBe('late');
    const again = await markAllPresent(['s1', 's2', 's3'], { classId: 'c1', semesterId: 'm1', date: base.date });
    expect(again).toEqual([attendanceId('s3', base.date)]);
    await setAttendance(base, null);
    expect((await db.attendanceRecords.get(attendanceId('s1', base.date)))?.deleted).toBe(1);
  });
});
