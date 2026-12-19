import { describe, it, expect } from 'vitest';
import { layoutDay, weekDates } from '../src/lib/domain/schedule';
import { parseTtView, DEFAULT_TT_VIEW } from '../src/lib/stores/timetableView';

const r = (id: string, s: number, e: number) => ({ id, startMin: s, endMin: e });
const lanes = (items: ReturnType<typeof r>[]) => Object.fromEntries(layoutDay(items).map((p) => [p.item.id, `${p.col}/${p.cols}`]));

describe('layoutDay (side-by-side overlaps)', () => {
  it('lone and touching blocks take the full width', () => {
    expect(lanes([r('a', 480, 540), r('b', 540, 600)])).toEqual({ a: '0/1', b: '0/1' });
  });
  it('two overlapping blocks sit side by side', () => {
    expect(lanes([r('a', 480, 600), r('b', 510, 570)])).toEqual({ a: '0/2', b: '1/2' });
  });
  it('a chain shares one lane count and reuses a freed lane', () => {
    // a 8-10, b 9-11, c 10-12: a and c never overlap, so c reuses lane 0; all three are half width.
    expect(lanes([r('c', 600, 720), r('a', 480, 600), r('b', 540, 660)])).toEqual({ a: '0/2', b: '1/2', c: '0/2' });
  });
  it('three at once give thirds; a later separate block is full width again', () => {
    expect(lanes([r('a', 480, 540), r('b', 480, 540), r('c', 500, 530), r('d', 600, 660)]))
      .toEqual({ a: '0/3', b: '1/3', c: '2/3', d: '0/1' });
  });
  it('empty day', () => { expect(layoutDay([])).toEqual([]); });
});

describe('weekDates', () => {
  it('starts on the setting day (Sunday default, Saturday)', () => {
    expect(weekDates('2026-12-17')).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(weekDates('2026-12-17', 6)[0]).toBe('2026-12-12');
    expect(weekDates('2026-12-19', 6)[0]).toBe('2026-12-19');
  });
});

describe('timetable view prefs (device-only)', () => {
  it('defaults and validation', () => {
    expect(parseTtView(null)).toEqual(DEFAULT_TT_VIEW);
    expect(parseTtView('{"mode":"day","filter":"vip"}')).toEqual({ mode: 'day', filter: 'vip' });
    expect(parseTtView('{"mode":"month","filter":"class:abc"}')).toEqual({ mode: 'week', filter: 'class:abc' });
    expect(parseTtView('{"filter":"class:"}').filter).toBe('all');
    expect(parseTtView('{oops')).toEqual(DEFAULT_TT_VIEW);
  });
});
