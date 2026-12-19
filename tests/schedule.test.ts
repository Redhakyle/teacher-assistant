import { describe, it, expect } from 'vitest';
import {
  overlaps, expandOccurrences, textColorFor, contrastRatio, colorDistance, PRESET_COLORS, nextPresetColor,
  toMin, fromMin, weekdayOf, startOfWeek, addDays, todayAlgiers, classKind
} from '../src/lib/domain/schedule';
import type { TimetableSession } from '../src/lib/db/types';

const ses = (p: Partial<TimetableSession>): TimetableSession => ({
  id: 's', classId: 'c', weekday: 0, startMin: 480, endMin: 540, exceptions: {},
  recurrence: { type: 'weekly', startDate: '2026-12-01' }, createdAt: 1, updatedAt: 1, ...p
});

describe('time', () => {
  it('toMin / fromMin', () => {
    expect(toMin('08:30')).toBe(510);
    expect(toMin('8:05')).toBe(485);
    expect(toMin('24:00')).toBeNaN();
    expect(toMin('ab')).toBeNaN();
    expect(fromMin(510)).toBe('08:30');
  });
  it('touching times do not overlap', () => {
    expect(overlaps({ startMin: 480, endMin: 540 }, { startMin: 540, endMin: 600 })).toBe(false);
    expect(overlaps({ startMin: 540, endMin: 600 }, { startMin: 480, endMin: 540 })).toBe(false);
  });
  it('real overlaps and containment', () => {
    expect(overlaps({ startMin: 480, endMin: 541 }, { startMin: 540, endMin: 600 })).toBe(true);
    expect(overlaps({ startMin: 480, endMin: 720 }, { startMin: 540, endMin: 600 })).toBe(true);
    expect(overlaps({ startMin: 540, endMin: 600 }, { startMin: 540, endMin: 600 })).toBe(true);
  });
});

describe('dates', () => {
  it('weekday, week start, day math across months/years', () => {
    expect(weekdayOf('2026-12-20')).toBe(0); // Sunday
    expect(weekdayOf('2026-12-18')).toBe(5); // Friday
    expect(startOfWeek('2026-12-18', 0)).toBe('2026-12-13');
    expect(startOfWeek('2026-12-18', 6)).toBe('2026-12-12');
    expect(startOfWeek('2026-12-13', 0)).toBe('2026-12-13');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('today in Algiers (UTC+1), not UTC', () => {
    expect(todayAlgiers(Date.UTC(2026, 11, 18, 23, 30))).toBe('2026-12-19');
    expect(todayAlgiers(Date.UTC(2026, 11, 18, 22, 59))).toBe('2026-12-18');
  });
});

describe('expandOccurrences', () => {
  // Sunday weekly series 2026-12-06 .. 2027-01-03 (endDate inclusive)
  const s = ses({ weekday: 0, recurrence: { type: 'weekly', startDate: '2026-12-06', endDate: '2027-01-03' },
    exceptions: { '2026-12-13': { cancelled: true }, '2026-12-20': { startMin: 600, endMin: 660, room: 'B2' } } });

  it('weekly with cancelled + changed date and endDate', () => {
    const occ = expandOccurrences([s], '2026-11-01', '2027-02-01');
    expect(occ.map((o) => o.date)).toEqual(['2026-12-06', '2026-12-20', '2026-12-27', '2027-01-03']);
    const moved = occ.find((o) => o.date === '2026-12-20')!;
    expect([moved.startMin, moved.endMin, moved.room, moved.changed]).toEqual([600, 660, 'B2', true]);
    expect(occ[0]).toMatchObject({ startMin: 480, endMin: 540, changed: false, weekday: 0 });
  });
  it('includeCancelled shows the cancelled date flagged', () => {
    const occ = expandOccurrences([s], '2026-12-13', '2026-12-13', { includeCancelled: true });
    expect(occ).toHaveLength(1);
    expect(occ[0].cancelled).toBe(true);
  });
  it('range limits, start mid-week, no endDate', () => {
    const t = ses({ weekday: 3, recurrence: { type: 'weekly', startDate: '2026-12-10' } }); // first Wed after = 12-16
    expect(expandOccurrences([t], '2026-12-01', '2026-12-31').map((o) => o.date)).toEqual(['2026-12-16', '2026-12-23', '2026-12-30']);
    expect(expandOccurrences([t], '2026-12-17', '2026-12-22')).toEqual([]);
  });
  it('once sessions, deleted skipped, sorted by date then time', () => {
    const once = ses({ id: 'o', weekday: 5, startMin: 300, endMin: 360, recurrence: { type: 'once', date: '2026-12-18' } });
    const late = ses({ id: 'l', weekday: 5, startMin: 900, endMin: 960, recurrence: { type: 'weekly', startDate: '2026-12-01' } });
    const gone = ses({ id: 'g', weekday: 5, deleted: 1 });
    const occ = expandOccurrences([late, gone, once], '2026-12-18', '2026-12-18');
    expect(occ.map((o) => o.sessionId)).toEqual(['o', 'l']);
    expect(expandOccurrences([once], '2026-12-19', '2026-12-31')).toEqual([]);
  });
});

describe('colors', () => {
  it('text color by WCAG contrast', () => {
    expect(textColorFor('#ffffff')).toBe('#000000');
    expect(textColorFor('#000000')).toBe('#ffffff');
    expect(textColorFor('#F0E442')).toBe('#000000'); // yellow
    expect(textColorFor('#000080')).toBe('#ffffff'); // navy
    expect(textColorFor('#332288')).toBe('#ffffff'); // indigo
    expect(textColorFor('#fff')).toBe('#000000');
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
  it('every preset gets at least 4.5:1 with its text color', () => {
    for (const c of PRESET_COLORS) expect(contrastRatio(c, textColorFor(c))).toBeGreaterThanOrEqual(4.5);
  });
  it('presets are 12, unique and perceptually distinct', () => {
    expect(PRESET_COLORS).toHaveLength(12);
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++)
      expect(colorDistance(PRESET_COLORS[i], PRESET_COLORS[j])).toBeGreaterThan(15);
  });
  it('colorDistance basics', () => {
    expect(colorDistance('#123456', '#123456')).toBe(0);
    expect(colorDistance('#000000', '#ffffff')).toBeCloseTo(100, 0);
    expect(colorDistance('#ff0000', '#fe0000')).toBeLessThan(1);
  });
  it('nextPresetColor: first unused, then least used', () => {
    expect(nextPresetColor([])).toBe(PRESET_COLORS[0]);
    expect(nextPresetColor([PRESET_COLORS[0].toLowerCase(), '#abcdef'])).toBe(PRESET_COLORS[1]);
    expect(nextPresetColor([...PRESET_COLORS, PRESET_COLORS[0]])).toBe(PRESET_COLORS[1]);
  });
  it('classKind is derived from where the id lives', () => {
    const school = new Set(['a']), vip = new Set(['b']);
    expect(classKind('a', school, vip)).toBe('group');
    expect(classKind('b', school, vip)).toBe('vip');
    expect(classKind('x', school, vip)).toBeUndefined();
  });
});
