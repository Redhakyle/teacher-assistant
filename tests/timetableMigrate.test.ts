import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { saveMany } from '../src/lib/db/repo';
import { ensureClassColors, ensureSessionsFromSlots, slotSessionId, vipSessionId } from '../src/lib/domain/timetableMigrate';
import { PRESET_COLORS } from '../src/lib/domain/schedule';
import type { PrivateStudent, SchoolClass, TimetableSlot } from '../src/lib/db/types';

beforeEach(() => { _setDb(new TeacherDB('tt-' + Math.random())); });

const cls = (id: string, createdAt: number, color?: string): SchoolClass =>
  ({ id, name: id, level: 1, stream: 'S', weeklyHours: 3, createdAt, updatedAt: 1, ...(color ? { color } : {}) });
const vip = (id: string, createdAt: number, schedule?: PrivateStudent['schedule']): PrivateStudent =>
  ({ id, name: id, kind: 'individual', hourlyRate: 1000, notes: '', active: true, createdAt, updatedAt: 1, schedule });
const slot = (id: string, p: Partial<TimetableSlot> = {}): TimetableSlot =>
  ({ id, classId: 'c1', day: 2, start: '08:00', end: '09:00', createdAt: Date.UTC(2026, 8, 10, 10), updatedAt: 1, ...p });

describe('ensureClassColors', () => {
  it('gives distinct presets in creation order, never overwrites, idempotent', async () => {
    await db.classes.bulkPut([cls('c2', 2), cls('c1', 1, '#123456'), cls('c3', 3)]);
    await db.privateStudents.bulkPut([vip('v1', 0)]);
    expect(await ensureClassColors()).toBe(3);
    const c = Object.fromEntries((await db.classes.toArray()).map((r) => [r.id, r.color]));
    expect(c.c1).toBe('#123456');
    expect(c.c2).toBe(PRESET_COLORS[0]);
    expect(c.c3).toBe(PRESET_COLORS[1]);
    expect((await db.privateStudents.get('v1'))!.color).toBe(PRESET_COLORS[2]);
    const before = await db.outbox.count();
    expect(await ensureClassColors()).toBe(0);
    expect(await db.outbox.count()).toBe(before);
  });
  it('skips a preset already chosen by hand', async () => {
    await db.classes.bulkPut([cls('a', 1, PRESET_COLORS[0].toLowerCase()), cls('b', 2)]);
    await ensureClassColors();
    expect((await db.classes.get('b'))!.color).toBe(PRESET_COLORS[1]);
  });
});

describe('ensureSessionsFromSlots', () => {
  it('converts slots and VIP schedule, keeps the old data, idempotent', async () => {
    await saveMany('timetableSlots', [slot('s1', { groupId: 'g1', room: 'A1' }), slot('s2', { deleted: 1 }), slot('s3', { start: 'bad' })]);
    await db.privateStudents.bulkPut([vip('v1', Date.UTC(2026, 9, 1, 23, 30), [{ day: 4, time: '17:00' }, { day: 6, time: '10:00', end: '11:30' }])]);
    expect(await ensureSessionsFromSlots()).toBe(3);
    const s1 = (await db.timetableSessions.get(slotSessionId('s1')))!;
    expect(s1).toMatchObject({ classId: 'c1', groupId: 'g1', room: 'A1', weekday: 2, startMin: 480, endMin: 540, exceptions: {},
      recurrence: { type: 'weekly', startDate: '2026-09-10' } });
    const v0 = (await db.timetableSessions.get(vipSessionId('v1', 0)))!;
    expect(v0).toMatchObject({ classId: 'v1', weekday: 4, startMin: 1020, endMin: 1080, recurrence: { startDate: '2026-10-02' } }); // Algiers date
    expect((await db.timetableSessions.get(vipSessionId('v1', 1)))!.endMin).toBe(690);
    // old data untouched (backup)
    expect(await db.timetableSlots.count()).toBe(3);
    expect((await db.privateStudents.get('v1'))!.schedule).toHaveLength(2);
    // second run: nothing new; a deleted session is not recreated
    expect(await ensureSessionsFromSlots()).toBe(0);
    await db.timetableSessions.update(slotSessionId('s1'), { deleted: 1 });
    expect(await ensureSessionsFromSlots()).toBe(0);
    expect((await db.timetableSessions.get(slotSessionId('s1')))!.deleted).toBe(1);
  });
  it('new slot added later is converted, existing sessions kept as edited', async () => {
    await saveMany('timetableSlots', [slot('s1')]);
    await ensureSessionsFromSlots();
    await db.timetableSessions.update(slotSessionId('s1'), { startMin: 500 });
    await saveMany('timetableSlots', [slot('s4', { day: 0 })]);
    expect(await ensureSessionsFromSlots()).toBe(1);
    expect((await db.timetableSessions.get(slotSessionId('s1')))!.startMin).toBe(500);
  });
});
