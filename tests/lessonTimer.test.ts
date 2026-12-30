import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import Dexie from 'dexie';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import type { LessonStage } from '../src/lib/db/types';
import {
  addStage, removeStage, moveStage, moveBorder, borderAt, unwrap, slices, totalMinutes, parseMinutes, cleanStages, sameStages, isBlankPlan,
  newStage, startRun, position, pauseRun, resumeRun, skipStage, isRunning, addMinute, canAddMinute, restartRun, mergeEdit, applyEdit, upcomingEnds, clockText, parseDraft, parseRun, emptyDraft, MAX_STAGES
} from '../src/lib/domain/lessonTimer';
import { createTemplate, updateTemplate, renameTemplate, duplicateTemplate, deleteTemplate, copyName } from '../src/lib/domain/lessonTemplates';
import { createBackup, parseBackup, restoreBackup } from '../src/lib/backup/backup';

const S = (...m: number[]): LessonStage[] => m.map((minutes, i) => ({ id: 's' + i, name: 'S' + i, minutes, color: '#0072B2', icon: 'clock' }));
const mins = (s: LessonStage[]) => s.map((x) => x.minutes);

describe('stage list', () => {
  it('adds with a new color, up to 12; never removes the last one', () => {
    let s = [newStage([])];
    for (let i = 0; i < 20; i++) s = addStage(s);
    expect(s).toHaveLength(MAX_STAGES);
    expect(new Set(s.map((x) => x.color)).size).toBe(12);
    expect(new Set(s.map((x) => x.id)).size).toBe(12);
    const one = S(5);
    expect(removeStage(one, 's0')).toBe(one);
    expect(removeStage(S(5, 6), 's0').map((x) => x.id)).toEqual(['s1']);
  });
  it('reorders, and stops at both ends', () => {
    const s = S(1, 2, 3);
    expect(mins(moveStage(s, 's0', 1))).toEqual([2, 1, 3]);
    expect(moveStage(s, 's0', -1)).toBe(s);
    expect(moveStage(s, 's2', 1)).toBe(s);
  });
  it('reads typed minutes', () => {
    expect(['5', ' 45 ', '999', '٢٥', '0', '', '4.5', 'x', '-3'].map(parseMinutes)).toEqual([5, 45, 180, 25, null, null, null, null, null]);
  });
  it('makes stored stages safe', () => {
    const c = cleanStages([{ id: 'a', name: 'x'.repeat(90), minutes: 500, color: 'red', icon: 'unknown' }, { id: 'a', minutes: 0 }, null, 'no']);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ id: 'a', minutes: 180, icon: 'unknown' });
    expect(c[0].name).toHaveLength(60);
    expect(c[1].id).not.toBe('a');
    expect(c[1].minutes).toBe(1);
    expect(cleanStages(undefined)).toHaveLength(1);
  });
  it('knows when a lesson differs from its template', () => {
    expect(sameStages(S(5, 10), S(5, 10).map((s) => ({ ...s, id: 'other' + s.id })))).toBe(true);
    expect(sameStages(S(5, 10), S(5, 11))).toBe(false);
    expect(sameStages(S(5, 10), S(5))).toBe(false);
    expect(isBlankPlan([newStage([])])).toBe(true);
    expect(isBlankPlan(S(10))).toBe(false);
  });
});

describe('circle', () => {
  it('slices follow the minutes and close the circle', () => {
    expect(slices(S(15, 30, 15)).map((s) => [s.start, s.end])).toEqual([[0, .25], [.25, .75], [.75, 1]]);
  });
  it('moving a border keeps the total and touches only its two stages', () => {
    const s = S(10, 20, 30);
    expect(borderAt(s, 0)).toBe(10);
    expect(mins(moveBorder(s, 0, 14.4))).toEqual([14, 16, 30]);
    expect(mins(moveBorder(s, 1, 12))).toEqual([10, 2, 48]);
    expect(mins(moveBorder(s, 0, -50))).toEqual([1, 29, 30]);
    expect(mins(moveBorder(s, 0, 500))).toEqual([29, 1, 30]);
    expect(moveBorder(s, 2, 5)).toBe(s); // the top of the circle is not a border
    expect(moveBorder(s, 0, 10)).toBe(s);
  });
  it('a border never makes a stage longer than 180 minutes', () => {
    expect(mins(moveBorder(S(150, 150), 0, 300))).toEqual([180, 120]);
    expect(mins(moveBorder(S(150, 150), 0, 0))).toEqual([120, 180]);
  });
  it('dragging past 12 o\'clock does not flip to the other side', () => {
    expect(unwrap(0.02, 0.98)).toBeCloseTo(1.02);
    expect(unwrap(0.98, 0.02)).toBeCloseTo(-0.02);
    expect(unwrap(0.5, 0.45)).toBe(0.5);
  });
});

describe('running position (from the clock)', () => {
  const T = 1_000_000, M = 60_000;
  const run = startRun('plan', S(5, 10), 'Reading', 't1', T);
  it('goes to the next stage by itself and ends', () => {
    expect(position(run, T)).toEqual({ index: 0, elapsed: 0, left: 5 * M, ended: false });
    expect(position(run, T + 5 * M)).toEqual({ index: 1, elapsed: 0, left: 10 * M, ended: false });
    expect(position(run, T + 15 * M)).toMatchObject({ index: 1, left: 0, ended: true });
    expect(position(run, T + 999 * M).ended).toBe(true); // app closed for hours
    expect(position(run, T - 5000).left).toBe(5 * M); // clock set back
  });
  it('pause keeps the time, however long; resume continues from there', () => {
    const p = pauseRun(run, T + 7 * M);
    expect(position(p, T + 500 * M)).toEqual({ index: 1, elapsed: 2 * M, left: 8 * M, ended: false });
    expect(pauseRun(p, T + 9 * M)).toBe(p);
    expect(isRunning(p, T + 7 * M)).toBe(false);
    const r = resumeRun(parseRun(JSON.stringify(p))!, T + 100 * M);
    expect(position(r, T + 101 * M)).toMatchObject({ index: 1, left: 7 * M });
    expect(isRunning(r, T + 101 * M)).toBe(true);
    expect(isRunning(r, T + 108 * M)).toBe(false);
    expect(resumeRun(r, T + 105 * M)).toBe(r); // two quick presses must not lose time
  });
  it('skip starts the next stage now; skipping the last one ends the lesson', () => {
    const s = skipStage(run, T + 2 * M);
    expect(position(s, T + 3 * M)).toEqual({ index: 1, elapsed: M, left: 9 * M, ended: false });
    const p = skipStage(pauseRun(run, T + M), T + 2 * M);
    expect(position(p, T + 60 * M)).toEqual({ index: 1, elapsed: 0, left: 10 * M, ended: false }); // still paused
    const e = skipStage(s, T + 4 * M);
    expect(position(parseRun(JSON.stringify(e))!, T + 4 * M)).toMatchObject({ index: 1, left: 0, ended: true });
    expect(skipStage(e, T + 5 * M)).toBe(e);
    expect(resumeRun(pauseRun(e, T + 5 * M), T + 6 * M)).toBe(e);
  });
  it('+1 minute lengthens the current stage; after the end it reopens the last one', () => {
    const a = addMinute(run, T + 2 * M);
    expect(position(a, T + 2 * M)).toEqual({ index: 0, elapsed: 2 * M, left: 4 * M, ended: false });
    expect(mins(a.stages)).toEqual([6, 10]);
    expect(run.stages[0].ms).toBe(5 * M);
    const p = addMinute(pauseRun(run, T + 2 * M), T + 50 * M);
    expect(position(p, T + 99 * M).left).toBe(4 * M); // still paused
    const e = addMinute(run, T + 60 * M);
    expect(position(e, T + 60 * M)).toEqual({ index: 1, elapsed: 10 * M, left: M, ended: false });
    expect(position(e, T + 61 * M).ended).toBe(true);
    const full = startRun('one', S(180), '', undefined, T);
    expect(canAddMinute(full, T)).toBe(false);
    expect(addMinute(full, T)).toBe(full);
  });
  it('restarts this stage or the whole lesson', () => {
    expect(position(restartRun(run, 'stage', T + 7 * M), T + 8 * M)).toMatchObject({ index: 1, elapsed: M });
    expect(position(restartRun(run, 'all', T + 7 * M), T + 8 * M)).toMatchObject({ index: 0, elapsed: M });
    expect(position(restartRun(pauseRun(run, T + 7 * M), 'stage', T + 9 * M), T + 20 * M)).toMatchObject({ index: 1, elapsed: 0 });
    expect(position(restartRun(run, 'all', T + 99 * M), T + 100 * M)).toMatchObject({ index: 0, elapsed: M, ended: false });
  });
  it('edits the lesson while it runs', () => {
    const r = startRun('plan', S(5, 10, 20), '', undefined, T);
    const open = r.stages.slice(1); // opened during stage 2
    const at = T + 8.5 * M; // 3:30 used
    const e = applyEdit(r, [{ ...open[0], minutes: 1 }, S(1, 1, 1, 7)[3], open[1]], at);
    expect(e.stages.map((s) => [s.id, s.minutes, s.ms])).toEqual([['s0', 5, 5 * M], ['s1', 4, 4 * M], ['s3', 7, 7 * M], ['s2', 20, 20 * M]]);
    expect(position(e, at)).toEqual({ index: 1, elapsed: 3.5 * M, left: 0.5 * M, ended: false });
    expect(position(applyEdit(pauseRun(r, at), open, at), at + 9 * M)).toEqual(position(r, at)); // paused, nothing changed
    expect(parseRun(JSON.stringify(e))).toEqual(e);
  });
  it('the timer may reach the next stage, or the end, while the editor is open', () => {
    const r = startRun('plan', S(5, 10, 20), '', undefined, T);
    const [a, b, c] = r.stages;
    // Opened in stage 1, applied in stage 2: b was moved behind c, but it is running now.
    expect(applyEdit(r, [{ ...a, minutes: 50 }, c, b], T + 6 * M).stages.map((s) => [s.id, s.minutes])).toEqual([['s0', 5], ['s1', 10], ['s2', 20]]);
    // b was removed in the editor: go on with c from its start.
    const gone = applyEdit(r, [a, c], T + 6 * M);
    expect(gone.stages.map((s) => s.id)).toEqual(['s0', 's2']);
    expect(position(gone, T + 6 * M)).toMatchObject({ index: 1, elapsed: 0, left: 20 * M });
    expect(mergeEdit(r, [a, c], T + 6 * M).current).toBeUndefined();
    expect(applyEdit(r, [a], T + 6 * M)).toBe(r); // nothing left: keep the lesson
    // Finished meanwhile: a new stage starts now; a longer last stage goes on.
    expect(position(applyEdit(r, [c, S(1, 1, 1, 7)[3]], T + 99 * M), T + 100 * M)).toMatchObject({ index: 3, elapsed: M, ended: false });
    expect(position(applyEdit(r, [{ ...c, minutes: 25 }], T + 99 * M), T + 99 * M)).toMatchObject({ index: 2, left: 5 * M, ended: false });
    expect(position(applyEdit(r, [c], T + 99 * M), T + 99 * M).ended).toBe(true);
  });
  it('knows the sounds to come, never the missed ones', () => {
    expect(upcomingEnds(run, T + 2 * M)).toEqual([{ inMs: 3 * M, last: false }, { inMs: 13 * M, last: true }]);
    expect(upcomingEnds(run, T + 6 * M)).toEqual([{ inMs: 9 * M, last: true }]);
    expect([upcomingEnds(run, T + 99 * M), upcomingEnds(pauseRun(run, T), T), upcomingEnds(null, T)]).toEqual([[], [], []]);
  });
  it('is the same after a refresh', () => {
    const again = parseRun(JSON.stringify(run))!;
    expect(again).toEqual(run);
    expect(position(again, T + 7 * M)).toEqual(position(run, T + 7 * M));
  });
  it('copies the stages, and refuses broken state', () => {
    const src = S(5); const r = startRun('one', src, '', undefined, T);
    src[0].minutes = 99;
    expect(r.stages[0].ms).toBe(5 * M);
    for (const bad of [null, '', '{', '[]', '{"v":2}', JSON.stringify({ ...run, index: 7 }), JSON.stringify({ ...run, stages: [] })]) expect(parseRun(bad)).toBeNull();
  });
  it('writes the countdown', () => {
    expect([300000, 299001, 59000, 3900000, 0].map(clockText)).toEqual(['5:00', '5:00', '0:59', '1:05:00', '0:00']);
  });
});

describe('unsaved setup', () => {
  it('survives closing the app, with an open template editor', () => {
    const d = { ...emptyDraft(), plan: S(5, 6), templateId: 't', edit: { id: 't', name: 'R', stages: S(7) } };
    expect(parseDraft(JSON.stringify(d))).toEqual(d);
  });
  it('broken storage gives a fresh setup', () => {
    for (const bad of [null, '{', '5', '{"mode":"zzz","plan":"no"}']) expect(parseDraft(bad)).toMatchObject({ mode: 'plan', plan: [{ minutes: 10 }] });
  });
});

describe('templates', () => {
  beforeEach(() => { _setDb(new TeacherDB('timer-' + Math.random())); });
  const live = async () => (await db.lessonTemplates.toArray()).filter((t) => !t.deleted);

  it('create, edit, rename, duplicate, delete, undo; every step is queued for sync', async () => {
    const t = await createTemplate('  Reading lesson ', S(5, 25));
    expect(t.name).toBe('Reading lesson');
    await updateTemplate(t.id, { name: 'Reading', stages: S(5, 30) });
    await renameTemplate(t.id, 'Reading B1');
    await renameTemplate(t.id, '   '); // ignored
    expect(await db.lessonTemplates.get(t.id)).toMatchObject({ name: 'Reading B1', stages: [{ minutes: 5 }, { minutes: 30 }] });
    const c = (await duplicateTemplate(t.id, '(copy)'))!;
    expect(c.name).toBe('Reading B1 (copy)');
    await updateTemplate(c.id, { name: c.name, stages: S(1) });
    expect((await db.lessonTemplates.get(t.id))!.stages).toHaveLength(2); // the original is untouched
    const undo = await deleteTemplate(t.id);
    expect((await live()).map((x) => x.id)).toEqual([c.id]);
    await undo();
    expect(await live()).toHaveLength(2);
    expect(await db.outbox.where('table').equals('lessonTemplates').count()).toBe(7);
  });
  it('saving a template deleted meanwhile keeps the work as a new one', async () => {
    const t = await createTemplate('Grammar', S(5));
    await deleteTemplate(t.id);
    const id = await updateTemplate(t.id, { name: 'Grammar', stages: S(9) });
    expect(id).not.toBe(t.id);
    expect((await live()).map((x) => x.stages[0].minutes)).toEqual([9]);
  });
  it('needs a name; copy names are unique and at most 80 long', async () => {
    await expect(createTemplate('  ', S(5))).rejects.toThrow();
    expect(copyName('A', ['A (copy)'], '(copy)')).toBe('A (copy) 2');
    expect(copyName('x'.repeat(80), [], '(copy)')).toHaveLength(80);
  });
  it('are in the backup; an older backup without them still restores', async () => {
    await createTemplate('Reading', S(5));
    const text = JSON.stringify(await createBackup('t'));
    _setDb(new TeacherDB('timer-' + Math.random()));
    const p = parseBackup(text);
    if (!p.ok) throw new Error('backup refused');
    await restoreBackup(p.backup, 'merge');
    expect((await live()).map((t) => t.name)).toEqual(['Reading']);
    const old = parseBackup('{"app":"teacher-assistant","format":1,"tables":{"classes":[]}}');
    if (!old.ok) throw new Error('old backup refused');
    await restoreBackup(old.backup, 'merge');
    expect(await live()).toHaveLength(1);
  });
  it('a database from the version before (v4) opens with its data', async () => {
    const name = 'timer-old-' + Math.random();
    const v4 = new Dexie(name);
    v4.version(4).stores({ classes: 'id, updatedAt', timetableSessions: 'id, classId, weekday, updatedAt' });
    await v4.table('classes').put({ id: 'c1', name: '2AS', updatedAt: 1 });
    v4.close();
    _setDb(new TeacherDB(name));
    expect((await db.classes.get('c1'))!.name).toBe('2AS');
    expect(await db.lessonTemplates.count()).toBe(0);
  });
});
