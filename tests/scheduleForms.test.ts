import { describe, it, expect } from 'vitest';
import { findConflicts, similarColors, isHex, PRESET_COLORS, colorDistance, SIMILAR_COLOR } from '../src/lib/domain/schedule';
import type { TimetableSession } from '../src/lib/db/types';

const ses = (p: Partial<TimetableSession> & { id: string }): TimetableSession => ({
  classId: 'c', weekday: 0, startMin: 480, endMin: 540, recurrence: { type: 'weekly', startDate: '2026-09-01' }, exceptions: {}, createdAt: 0, updatedAt: 0, ...p
});

describe('P2 color helpers', () => {
  it('isHex', () => { expect(isHex('#0072B2')).toBe(true); expect(isHex('0072B2')).toBe(false); expect(isHex('#fff')).toBe(false); });
  it('presets are never "similar" to each other', () => {
    for (const a of PRESET_COLORS) for (const b of PRESET_COLORS) if (a !== b) expect(colorDistance(a, b)).toBeGreaterThanOrEqual(SIMILAR_COLOR);
  });
  it('names same and near colors, not self, closest first', () => {
    const others = [{ id: '1', color: '#0072B2' }, { id: '2', color: '#0074B5' }, { id: '3', color: '#E69F00' }, { id: 'me', color: '#0072B2' }];
    expect(similarColors('#0072B2', others, 'me').map((o) => o.id)).toEqual(['1', '2']);
  });
});

describe('findConflicts', () => {
  const a = ses({ id: 'a' });
  it('weekly vs weekly: same day + overlapping time', () => {
    expect(findConflicts({ weekday: 0, startMin: 510, endMin: 570, recurrence: { type: 'weekly', startDate: '2026-10-01' } }, [a]).length).toBe(1);
    expect(findConflicts({ weekday: 1, startMin: 510, endMin: 570, recurrence: { type: 'weekly', startDate: '2026-10-01' } }, [a]).length).toBe(0);
    expect(findConflicts({ weekday: 0, startMin: 540, endMin: 600, recurrence: { type: 'weekly', startDate: '2026-10-01' } }, [a]).length).toBe(0);
  });
  it('weekly ranges that do not meet do not conflict', () => {
    const old = ses({ id: 'o', recurrence: { type: 'weekly', startDate: '2026-01-01', endDate: '2026-06-30' } });
    expect(findConflicts({ weekday: 0, startMin: 480, endMin: 540, recurrence: { type: 'weekly', startDate: '2026-09-01' } }, [old]).length).toBe(0);
  });
  it('once vs weekly uses the occurrence (cancelled date does not count)', () => {
    // 2026-12-20 is a Sunday
    const c = { weekday: 0, startMin: 500, endMin: 520, recurrence: { type: 'once' as const, date: '2026-12-20' } };
    expect(findConflicts(c, [a])[0]?.date).toBe('2026-12-20');
    expect(findConflicts(c, [ses({ id: 'x', exceptions: { '2026-12-20': { cancelled: true } } })]).length).toBe(0);
  });
  it('skips itself and deleted sessions', () => {
    expect(findConflicts({ id: 'a', weekday: 0, startMin: 480, endMin: 540, recurrence: a.recurrence }, [a, ses({ id: 'd', deleted: 1 })]).length).toBe(0);
  });
});
