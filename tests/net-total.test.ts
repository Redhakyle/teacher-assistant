import { describe, it, expect } from 'vitest';
import { categoryScore, tally, caMark } from '../src/lib/domain/scoring';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import { CATEGORIES, type Category } from '../src/lib/db/types';

/**
 * Decision 4 (confirmed by the teacher): the score uses the NET total of taps,
 * and the displayed score is clamped so it never goes below 0 (or above the weight).
 * Default settings: weight 4, 10 minuses to zero, so one tap = 0.4.
 */
const taps = (cat: Category, minus: number, plus: number) => [
  ...Array.from({ length: minus }, () => ({ category: cat, value: -1 })),
  ...Array.from({ length: plus }, () => ({ category: cat, value: 1 }))
];

describe('net total: 12 minuses then 4 pluses', () => {
  it('each category: net -8 -> 4 - 8 x 0.4 = 0.8 / 4', () => {
    for (const c of CATEGORIES) {
      const t = tally(taps(c, 12, 4));
      expect(t[c]).toEqual({ plus: 4, minus: 12, net: -8 });
      expect(caMark(t, DEFAULT_SETTINGS).scores[c]).toBeCloseTo(0.8, 10);
    }
  });

  it('the same in all five categories gives 5 x 0.8 = 4.0 / 20', () => {
    const all = CATEGORIES.flatMap((c) => taps(c, 12, 4));
    expect(caMark(tally(all), DEFAULT_SETTINGS).total).toBeCloseTo(4.0, 10);
  });

  it('shown score after every tap never drops below 0', () => {
    let net = 0;
    const shown: number[] = [];
    for (const v of [...Array(12).fill(-1), ...Array(4).fill(1)]) {
      net += v;
      shown.push(Math.round(categoryScore(net, 4, 10) * 10) / 10);
    }
    expect(shown).toEqual([3.6, 3.2, 2.8, 2.4, 2, 1.6, 1.2, 0.8, 0.4, 0, 0, 0, 0, 0, 0.4, 0.8]);
    expect(Math.min(...shown)).toBe(0);
  });

  it('more minuses than the floor (15 then 4): net -11 -> still 0, never negative', () => {
    const t = tally(taps('behavior', 15, 4));
    expect(t.behavior.net).toBe(-11);
    expect(caMark(t, DEFAULT_SETTINGS).scores.behavior).toBe(0);
  });
});
