import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { save } from '../src/lib/db/repo';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import { caResult, minusPointsSince, saveImport, setCaBase, caBaseId, sameAssessment, semesterForDate, colStats } from '../src/lib/domain/results';
import { parseMark, itemMax } from '../src/lib/domain/grades';
import { createBackup, parseBackup, restoreBackup } from '../src/lib/backup/backup';
import type { CaBase, AssessmentEvent } from '../src/lib/db/types';

beforeEach(async () => { _setDb(new TeacherDB('res-' + Math.random())); });

const S = DEFAULT_SETTINGS;
const base = (p: Partial<CaBase> = {}): CaBase => ({
  id: 'x', classId: 'c', semesterId: 's', studentId: 'st', value: 16, max: 20, date: '2026-10-01', source: 'import', setAt: 1000,
  createdAt: 1000, updatedAt: 1000, ...p
});

describe('Continuous Assessment with a base', () => {
  it('no base: start-at-full formula (20 with no minuses)', () => {
    expect(caResult(null, [], [], S)).toMatchObject({ value: 20, max: 20, base: null });
  });
  it('base minus minuses recorded after it', () => {
    // default: weight 4, max penalties 10 -> one minus = 0.4
    const ev = [
      { category: 'behavior' as const, value: -1, createdAt: 500 },  // before the base: ignored
      { category: 'behavior' as const, value: -1, createdAt: 2000 },
      { category: 'copybook' as const, value: -1, createdAt: 3000 },
      { category: 'participation' as const, value: 1, createdAt: 3000 } // pluses never raise a base
    ];
    const r = caResult(base(), ev, [], S);
    expect(r.minus).toBeCloseTo(0.8);
    expect(r.value).toBe(15.2);
  });
  it('attendance after the base counts with the attendance values', () => {
    expect(minusPointsSince([], [{ status: 'absent', updatedAt: 2000 }, { status: 'late', updatedAt: 2000 }, { status: 'justified', updatedAt: 2000 }, { status: 'absent', updatedAt: 10 }], 1000, S)).toBeCloseTo(0.6);
  });
  it('never below 0', () => {
    const many = Array.from({ length: 60 }, () => ({ category: 'behavior' as const, value: -1, createdAt: 2000 }));
    expect(caResult(base({ value: 2 }), many, [], S).value).toBe(0);
  });
  it('a base out of 10 is scaled to the CA maximum', () => {
    expect(caResult(base({ value: 7.5, max: 10 }), [], [], S).value).toBe(15);
  });
});

describe('saving an import', () => {
  it('test import: new item with max, source and marks (absent kept); undo removes it', async () => {
    const r = await saveImport({ classId: 'c', semesterId: 's', category: 'exam', title: 'Term 1 Exam', date: '2025-12-10', max: 40, rows: [
      { studentId: 'a', value: 35.5, absent: false }, { studentId: 'b', value: null, absent: true }
    ] });
    const item = (await db.gradedItems.get(r.itemId!))!;
    expect(item).toMatchObject({ type: 'exam', max: 40, source: 'import', date: '2025-12-10' });
    const entries = await db.gradeEntries.where('itemId').equals(item.id).toArray();
    expect(entries.map((e) => [e.studentId, e.mark, e.absent]).sort()).toEqual([['a', 35.5, false], ['b', undefined, true]]);
    expect(sameAssessment([item], 'exam', ' term 1 exam ', '2025-12-10')).toBe(true);
    await r.undo();
    expect((await db.gradedItems.get(item.id))!.deleted).toBe(1);
  });
  it('CA import sets bases; undo puts the previous base back', async () => {
    await setCaBase('c', 's', 'a', 12, 20, '2026-11-01');
    const r = await saveImport({ classId: 'c', semesterId: 's', category: 'ca', title: 'CA', date: '2026-12-01', max: 20, rows: [
      { studentId: 'a', value: 17, absent: false }, { studentId: 'b', value: 14, absent: false }, { studentId: 'z', value: null, absent: true }
    ] });
    expect(r.count).toBe(2);
    expect((await db.caBases.get(caBaseId('s', 'a')))!.value).toBe(17);
    expect(await db.caBases.get(caBaseId('s', 'z'))).toBeUndefined();
    await r.undo();
    expect((await db.caBases.get(caBaseId('s', 'a')))!).toMatchObject({ value: 12, deleted: 0 });
    expect((await db.caBases.get(caBaseId('s', 'b')))!.deleted).toBe(1);
  });
  it('a minus added after a CA import reduces it (base - minuses)', async () => {
    await saveImport({ classId: 'c', semesterId: 's', category: 'ca', title: 'CA', date: '2026-12-01', max: 20, rows: [{ studentId: 'a', value: 15, absent: false }] });
    await new Promise((r) => setTimeout(r, 5));
    await save<AssessmentEvent>('assessmentEvents', { studentId: 'a', classId: 'c', semesterId: 's', category: 'behavior', value: -1, kind: 'tap', date: '2026-12-02' });
    const b = await db.caBases.get(caBaseId('s', 'a'));
    const ev = await db.assessmentEvents.toArray();
    expect(caResult(b, ev, [], S).value).toBe(14.6); // 15 - 0.4
  });
});

describe('backup', () => {
  it('includes CA bases and restores them', async () => {
    await setCaBase('c', 's', 'a', 13, 20, '2026-11-01');
    const text = JSON.stringify(await createBackup('test'));
    _setDb(new TeacherDB('res2-' + Math.random()));
    const p = parseBackup(text);
    expect(p.ok).toBe(true);
    if (p.ok) await restoreBackup(p.backup, 'replace');
    expect((await db.caBases.get(caBaseId('s', 'a')))!.value).toBe(13);
  });
  it('an old backup without caBases still loads', async () => {
    const p = parseBackup(JSON.stringify({ app: 'teacher-assistant', format: 1, tables: { classes: [{ id: 'c1', name: 'A', level: 1, stream: '', weeklyHours: 3, createdAt: 1, updatedAt: 1 }] } }));
    expect(p.ok).toBe(true);
    if (p.ok) await restoreBackup(p.backup, 'merge');
    expect(await db.classes.count()).toBe(1);
    expect(await db.caBases.count()).toBe(0);
  });
});

describe('helpers', () => {
  it('parseMark keeps 0-20 by default and accepts a larger max', () => {
    expect(parseMark('21')).toBeNaN();
    expect(parseMark('100')).toBeNaN();
    expect(parseMark('35,5', 40)).toBe(35.5);
    expect(itemMax({})).toBe(20);
    expect(itemMax({ max: 40 })).toBe(40);
  });
  it('semester for a past date', () => {
    const sems = [{ id: 's1', start: '2025-09-01', end: '2025-12-31' }, { id: 's2', start: '2026-01-01', end: '2026-03-31' }];
    expect(semesterForDate(sems, '2025-11-02')?.id).toBe('s1');
    expect(semesterForDate(sems, '2027-01-01', sems[1])?.id).toBe('s2');
  });
  it('column stats ignore absent', () => {
    expect(colStats([10, null, 14, undefined])).toEqual({ avg: 12, max: 14, min: 10, n: 2 });
  });
});
