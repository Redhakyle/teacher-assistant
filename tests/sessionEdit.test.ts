import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { addSession, cancelDate, restoreDate, setException, overrideFor, splitSeries, endSeriesBefore } from '../src/lib/domain/sessions';
import { expandOccurrences, findConflicts } from '../src/lib/domain/schedule';
import { moveToTrash, restoreTrash } from '../src/lib/domain/trash';
import { deleteStudent } from '../src/lib/domain/private';
import { save } from '../src/lib/db/repo';
import type { SchoolClass, PrivateStudent } from '../src/lib/db/types';

beforeEach(() => { _setDb(new TeacherDB('s-' + Math.random())); });

// 2026-12-20 is a Sunday.
const base = { classId: 'c1', weekday: 0, startMin: 480, endMin: 540, recurrence: { type: 'weekly' as const, startDate: '2026-12-06' } };
const live = async () => (await db.timetableSessions.toArray()).filter((s) => !s.deleted);
const occ = async (from: string, to: string, inc = false) => expandOccurrences(await live(), from, to, { includeCancelled: inc });

describe('P4 this session only', () => {
  it('cancel writes an exception (no copy), restore removes it, undo puts it back', async () => {
    const s = await addSession(base);
    const undo = await cancelDate(s.id, '2026-12-20');
    expect(await db.timetableSessions.count()).toBe(1);
    expect((await occ('2026-12-20', '2026-12-20')).length).toBe(0);
    expect((await occ('2026-12-20', '2026-12-20', true))[0].cancelled).toBe(true);
    await undo();
    expect((await occ('2026-12-20', '2026-12-20')).length).toBe(1);
    await cancelDate(s.id, '2026-12-20');
    await restoreDate(s.id, '2026-12-20');
    expect((await db.timetableSessions.get(s.id))!.exceptions).toEqual({});
  });
  it('override keeps only what differs', async () => {
    const s = await addSession({ ...base, room: 'A' });
    expect(overrideFor(s, { startMin: 480, endMin: 540, room: 'A' })).toBeNull();
    await setException(s.id, '2026-12-20', overrideFor(s, { startMin: 600, endMin: 660, room: 'A' }));
    const o = await occ('2026-12-20', '2026-12-27');
    expect(o.map((x) => [x.date, x.startMin, x.room])).toEqual([['2026-12-20', 600, 'A'], ['2026-12-27', 480, 'A']]);
  });
  it('conflict check for one date ignores the session itself', async () => {
    const s = await addSession(base);
    expect(findConflicts({ id: s.id, weekday: 0, startMin: 490, endMin: 530, recurrence: { type: 'once', date: '2026-12-20' } }, await live())).toEqual([]);
  });
  it('a missing session throws and writes nothing', async () => {
    await expect(cancelDate('nope', '2026-12-20')).rejects.toThrow('session-missing');
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('P4 this and following', () => {
  it('splits: old ends the day before, new starts on the date; exceptions move', async () => {
    const s = await addSession(base);
    await cancelDate(s.id, '2026-12-13');
    await cancelDate(s.id, '2027-01-03');
    const undo = await splitSeries(s.id, '2026-12-20', { ...base, startMin: 600, endMin: 660, recurrence: { type: 'weekly', startDate: '2026-12-20' } });
    const rows = await live();
    expect(rows.length).toBe(2);
    const old = rows.find((r) => r.id === s.id)!;
    expect(old.recurrence).toEqual({ type: 'weekly', startDate: '2026-12-06', endDate: '2026-12-19' });
    expect(Object.keys(old.exceptions)).toEqual(['2026-12-13']);
    expect(Object.keys(rows.find((r) => r.id !== s.id)!.exceptions)).toEqual(['2027-01-03']);
    expect((await occ('2026-12-06', '2027-01-03')).map((o) => [o.date, o.startMin])).toEqual([['2026-12-06', 480], ['2026-12-20', 600], ['2026-12-27', 600]]);
    await undo();
    expect((await live()).length).toBe(1);
    expect((await db.timetableSessions.get(s.id))!.recurrence).toEqual(base.recurrence);
  });
  it('on the first date it edits the whole series', async () => {
    const s = await addSession(base);
    await splitSeries(s.id, '2026-12-06', { ...base, startMin: 600, endMin: 660 });
    expect((await live()).map((r) => r.startMin)).toEqual([600]);
  });
  it('delete following ends the series; on the first date deletes it', async () => {
    const s = await addSession(base);
    await endSeriesBefore(s.id, '2026-12-20');
    expect((await occ('2026-12-01', '2027-01-31')).map((o) => o.date)).toEqual(['2026-12-06', '2026-12-13']);
    await endSeriesBefore(s.id, '2026-12-06');
    expect(await live()).toEqual([]);
  });
});

describe('P4 no orphan sessions', () => {
  it('class delete takes its sessions to Recently deleted, restore brings them back', async () => {
    await save<SchoolClass>('classes', { id: 'c1', name: '1AS', level: '1AS', schoolYearId: 'y' } as never);
    await addSession(base);
    await addSession({ ...base, classId: 'other' });
    const item = await moveToTrash({ kind: 'class', classId: 'c1' });
    expect(item!.counts.sessions).toBe(1);
    expect((await live()).map((s) => s.classId)).toEqual(['other']);
    await restoreTrash(item!.id);
    expect((await live()).length).toBe(2);
  });
  it('VIP delete takes its sessions, undo brings them back', async () => {
    const v = await save<PrivateStudent>('privateStudents', { name: 'V', kind: 'individual', hourlyRate: 0, notes: '', active: true } as never);
    await addSession({ ...base, classId: v.id });
    const undo = await deleteStudent(v.id, [], []);
    expect(await live()).toEqual([]);
    await undo();
    expect((await live()).length).toBe(1);
  });
});
