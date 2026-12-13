import { describe, it, expect } from 'vitest';
import { monthGrid, upcoming, dueReminders, triggerTime, buildICS } from '../src/lib/domain/calendar';
import type { CalendarItem } from '../src/lib/db/types';

const item = (p: Partial<CalendarItem>): CalendarItem => ({ id: 'x', type: 'test', title: 'Test 1', date: '2026-12-20', notifyBefore: [], createdAt: 0, updatedAt: 0, ...p } as CalendarItem);

describe('month grid', () => {
  it('December 2026 starts on Tuesday; Sunday-first grid has 5 full weeks', () => {
    const g = monthGrid(2026, 11, 0);
    expect(g).toHaveLength(5);
    expect(g[0][0].date).toBe('2026-11-29');
    expect(g[0][2]).toEqual({ date: '2026-12-01', day: 1, inMonth: true });
    expect(g.at(-1)!.at(-1)!.date).toBe('2027-01-02');
    expect(g.flat().filter((c) => c.inMonth)).toHaveLength(31);
  });
});

describe('reminders', () => {
  const t = item({ id: 'a', date: '2026-12-20', notifyBefore: ['day', 'week'] });
  it('trigger times are 08:00 the day / week before', () => {
    expect(triggerTime('2026-12-20', 'day').toString()).toBe(new Date(2026, 11, 19, 8).toString());
    expect(triggerTime('2026-12-20', 'week').toString()).toBe(new Date(2026, 11, 13, 8).toString());
  });
  it('nothing before the week reminder, then week, then day, then today, then gone', () => {
    expect(dueReminders([t], new Date(2026, 11, 13, 7, 59))).toHaveLength(0);
    expect(dueReminders([t], new Date(2026, 11, 13, 8)).map((r) => r.kind)).toEqual(['week']);
    expect(dueReminders([t], new Date(2026, 11, 19, 9)).map((r) => r.key)).toEqual(['a:day:2026-12-20']);
    expect(dueReminders([t], new Date(2026, 11, 20, 7)).map((r) => r.kind)).toEqual(['today']);
    expect(dueReminders([t], new Date(2026, 11, 21, 7))).toHaveLength(0);
  });
  it('no reminder chosen still shows on the day; deleted items never show', () => {
    expect(dueReminders([item({ date: '2026-12-20' })], new Date(2026, 11, 20, 9)).map((r) => r.kind)).toEqual(['today']);
    expect(dueReminders([item({ date: '2026-12-20', deleted: 1 })], new Date(2026, 11, 20, 9))).toHaveLength(0);
  });
  it('upcoming is sorted by date then time and drops past items', () => {
    const l = [item({ id: '1', date: '2026-12-21' }), item({ id: '2', date: '2026-12-20', time: '10:00' }), item({ id: '3', date: '2026-12-20', time: '08:00' }), item({ id: '4', date: '2026-12-01' })];
    expect(upcoming(l, new Date(2026, 11, 13)).map((i) => i.id)).toEqual(['3', '2', '1']);
  });
});

describe('.ics export', () => {
  const ics = buildICS([
    item({ id: 'a', title: 'Test 1; unit 2, grammar', date: '2026-12-20', notifyBefore: ['day'], classId: 'c' }),
    item({ id: 'b', type: 'council', title: 'مجلس القسم للفصل الأول — اجتماع طويل جدا جدا جدا', date: '2026-12-22', time: '14:30', notifyBefore: ['day', 'week'] })
  ], { className: () => '2AS', typeName: (t) => t, now: new Date(Date.UTC(2026, 11, 13)) });
  const lines = ics.split('\r\n');
  it('is a valid calendar with CRLF lines, escaped text and alarms', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261220');
    expect(ics).toContain('DTEND;VALUE=DATE:20261221');
    expect(ics).toContain('SUMMARY:Test 1\; unit 2\\, grammar (2AS)');
    expect(ics).toContain('DTSTART:20261222T143000');
    expect(ics).toContain('DTEND:20261222T153000');
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(3);
    expect(ics).toContain('TRIGGER:-PT16H');
    expect(ics).toContain('TRIGGER:-P7D');
  });
  it('folds long UTF-8 lines at 75 octets', () => {
    const enc = new TextEncoder();
    for (const l of lines) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
    expect(lines.some((l) => l.startsWith(' '))).toBe(true);
  });
});
