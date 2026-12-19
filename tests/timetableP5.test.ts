// Update 6 P5: date edges (week boundary, month/year end, Algiers time zone) and a 60-session week.
import { describe, it, expect } from 'vitest';
import { expandOccurrences, weekDates, startOfWeek, todayAlgiers, weekdayOf, addDays, layoutDay } from '../src/lib/domain/schedule';
import type { TimetableSession } from '../src/lib/db/types';

const ses = (over: Partial<TimetableSession>): TimetableSession => ({
  id: 'a', classId: 'c', weekday: 4, startMin: 480, endMin: 540, recurrence: { type: 'weekly', startDate: '2026-12-01' },
  exceptions: {}, createdAt: 1, updatedAt: 1, ...over
} as TimetableSession);

describe('dates', () => {
  it('week boundary: Saturday belongs to the week that started the Sunday before; Sunday starts a new one', () => {
    expect(startOfWeek('2026-12-19', 0)).toBe('2026-12-13'); // Saturday
    expect(startOfWeek('2026-12-20', 0)).toBe('2026-12-20'); // Sunday
    expect(weekDates('2026-12-19', 0)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(startOfWeek('2026-12-20', 6)).toBe('2026-12-19'); // week starting Saturday
    expect(startOfWeek('2026-12-19', 1)).toBe('2026-12-14'); // week starting Monday
  });

  it('a weekly session crosses the month and the year end', () => {
    expect(weekdayOf('2026-12-31')).toBe(4); // Thursday
    const week = weekDates('2026-12-31', 0); // 27 Dec 2026 .. 2 Jan 2027
    expect([week[0], week[6]]).toEqual(['2026-12-27', '2027-01-02']);
    const occ = expandOccurrences([ses({}), ses({ id: 'b', weekday: 5 })], week[0], week[6]);
    expect(occ.map((o) => o.date)).toEqual(['2026-12-31', '2027-01-01']);
    const all = expandOccurrences([ses({})], '2026-12-20', '2027-01-20').map((o) => o.date);
    expect(all).toEqual(['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('no UTC off-by-one: "today" is the Algiers date (UTC+1, no DST)', () => {
    expect(todayAlgiers(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01'); // 00:30 in Algiers
    expect(todayAlgiers(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12-31');
    expect(todayAlgiers(new Date('2026-07-01T23:10:00Z'))).toBe('2026-07-02'); // summer: still UTC+1
    // Day arithmetic does not depend on the device zone (no Date parsing of local midnight).
    expect(weekdayOf('2027-01-01')).toBe(5);
  });
});

describe('performance', () => {
  it('a week with ~60 sessions is expanded for the visible range only and laid out fast', () => {
    const many: TimetableSession[] = Array.from({ length: 60 }, (_, i) => ses({
      id: 's' + i, classId: 'c' + (i % 12), weekday: i % 6, startMin: 480 + (i % 10) * 50, endMin: 480 + (i % 10) * 50 + 60,
      recurrence: { type: 'weekly', startDate: '2020-01-05' } // a long series: must not be expanded from 2020
    }));
    const week = weekDates('2026-12-16', 0);
    const t0 = performance.now();
    let occ = expandOccurrences(many, week[0], week[6]);
    for (let i = 0; i < 99; i++) occ = expandOccurrences(many, week[0], week[6]);
    const per = (performance.now() - t0) / 100;
    expect(occ.length).toBe(60);
    expect(occ.every((o) => o.date >= week[0] && o.date <= week[6])).toBe(true);
    for (const d of week) layoutDay(occ.filter((o) => o.date === d));
    expect(per).toBeLessThan(5); // ms per render; well under one frame
  });
});
