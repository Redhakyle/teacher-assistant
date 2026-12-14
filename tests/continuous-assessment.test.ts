import { describe, it, expect } from 'vitest';
import { continuousAssessment } from '../src/lib/domain/continuousAssessment';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';

const V = DEFAULT_SETTINGS.attendanceValues;
const ev = (category: 'attendance' | 'copybook' | 'assignments' | 'participation' | 'behavior', value: number) => ({ category, value });

describe('continuousAssessment', () => {
  it('is null (shown as "-") when there is no data', () => {
    expect(continuousAssessment([], [], V)).toBeNull();
    expect(continuousAssessment([], [{ status: 'present' }], V)).toBeNull();
  });
  it('averages the net score of the 5 criteria, 1 decimal', () => {
    // participation +3 -1 = 2, behavior -1, others 0 -> (2 - 1) / 5 = 0.2
    expect(continuousAssessment([ev('participation', 1), ev('participation', 1), ev('participation', 1), ev('participation', -1), ev('behavior', -1)], [], V)).toBe(0.2);
    // +1 in each criterion -> 1
    expect(continuousAssessment(['attendance', 'copybook', 'assignments', 'participation', 'behavior'].map((c) => ev(c as never, 1)), [], V)).toBe(1);
    // 2 / 5... rounding: 7 pluses in one criterion -> 1.4
    expect(continuousAssessment(Array.from({ length: 7 }, () => ev('copybook', 1)), [], V)).toBe(1.4);
  });
  it('counts older attendance records (absent -1, late -0.5)', () => {
    expect(continuousAssessment([], [{ status: 'absent' }, { status: 'late' }], V)).toBe(-0.3);
  });
});
