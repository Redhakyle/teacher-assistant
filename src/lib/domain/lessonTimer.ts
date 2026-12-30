import { isHex, nextPresetColor } from './schedule';
import { ulid } from '../db/ulid';
import type { LessonStage } from '../db/types';

/**
 * Lesson Timer: pure logic (stages, slice maths, time position, reading stored state). No DOM, no database.
 * Every function returns new arrays/objects, so the values can go straight into localStorage or IndexedDB.
 */

export const MIN_MINUTES = 1;
export const MAX_MINUTES = 180;
export const MAX_STAGES = 12;
export const MAX_STAGE_NAME = 60;
export const DEFAULT_ICON = 'clock';

export type TimerMode = 'one' | 'plan';

const clampMin = (n: number) => Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(n)));

export const newStage = (stages: LessonStage[], minutes = 10): LessonStage =>
  ({ id: ulid(), name: '', minutes, color: nextPresetColor(stages.map((s) => s.color)), icon: DEFAULT_ICON });

// ---------- stage list ----------
export const addStage = (stages: LessonStage[]) => (stages.length >= MAX_STAGES ? stages : [...stages, newStage(stages)]);
/** A lesson always keeps at least one stage. */
export const removeStage = (stages: LessonStage[], id: string) => (stages.length <= 1 ? stages : stages.filter((s) => s.id !== id));
export const setStage = (stages: LessonStage[], id: string, ch: Partial<Omit<LessonStage, 'id'>>) =>
  stages.map((s) => (s.id === id ? { ...s, ...ch } : s));
export function moveStage(stages: LessonStage[], id: string, delta: -1 | 1): LessonStage[] {
  const i = stages.findIndex((s) => s.id === id), j = i + delta;
  if (i < 0 || j < 0 || j >= stages.length) return stages;
  const out = [...stages];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
export const totalMinutes = (stages: Pick<LessonStage, 'minutes'>[]) => stages.reduce((n, s) => n + s.minutes, 0);

/** Typed minutes -> 1..180 (more becomes 180), or null for empty / not a number / 0. Accepts Arabic digits. */
export function parseMinutes(text: string): number | null {
  const v = text.trim()
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n < MIN_MINUTES ? null : Math.min(MAX_MINUTES, n);
}

/** Same lesson for the teacher? (order, names, minutes, colors, icons; ids do not matter) */
export const sameStages = (a: LessonStage[], b: LessonStage[]) =>
  a.length === b.length && a.every((s, i) =>
    s.name.trim() === b[i].name.trim() && s.minutes === b[i].minutes && s.color.toUpperCase() === b[i].color.toUpperCase() && s.icon === b[i].icon);

/** Nothing worth keeping: one untouched stage. */
export const isBlankPlan = (s: LessonStage[]) => s.length === 1 && !s[0].name.trim() && s[0].minutes === 10 && s[0].icon === DEFAULT_ICON;

/** Plain, valid stages from anything stored (another app version, an old backup, broken localStorage). Never empty. */
export function cleanStages(raw: unknown): LessonStage[] {
  const out: LessonStage[] = [];
  const ids = new Set<string>();
  for (const r of Array.isArray(raw) ? raw.slice(0, MAX_STAGES) : []) {
    if (!r || typeof r !== 'object') continue;
    const s = r as Partial<LessonStage>;
    const id = typeof s.id === 'string' && s.id && !ids.has(s.id) ? s.id : ulid();
    ids.add(id);
    out.push({
      id,
      name: typeof s.name === 'string' ? s.name.slice(0, MAX_STAGE_NAME) : '',
      minutes: typeof s.minutes === 'number' && Number.isFinite(s.minutes) ? clampMin(s.minutes) : 10,
      color: typeof s.color === 'string' && isHex(s.color) ? s.color : nextPresetColor(out.map((x) => x.color)),
      icon: typeof s.icon === 'string' && s.icon ? s.icon.slice(0, 30) : DEFAULT_ICON
    });
  }
  return out.length ? out : [newStage([])];
}

// ---------- circle ----------
export interface Slice { id: string; /** Fractions of the circle, clockwise from 12 o'clock. */ start: number; end: number }
export function slices(stages: LessonStage[]): Slice[] {
  const total = totalMinutes(stages);
  let at = 0;
  return stages.map((s) => { const start = at / total; at += s.minutes; return { id: s.id, start, end: at / total }; });
}

/** Minutes from the start of the lesson to the border after stage `i`. */
export const borderAt = (stages: LessonStage[], i: number) => totalMinutes(stages.slice(0, i + 1));

/**
 * Put the border between stage `i` and stage `i + 1` at `at` minutes from the start of the lesson. Whole minutes
 * move between those two stages only: the total never changes, and both stay within 1..180.
 */
export function moveBorder(stages: LessonStage[], i: number, at: number): LessonStage[] {
  const a = stages[i], b = stages[i + 1];
  if (!a || !b) return stages;
  const sum = a.minutes + b.minutes;
  const want = Math.round(at) - totalMinutes(stages.slice(0, i));
  const m = Math.min(sum - MIN_MINUTES, MAX_MINUTES, Math.max(MIN_MINUTES, sum - MAX_MINUTES, want));
  if (m === a.minutes) return stages;
  return stages.map((s, k) => (k === i ? { ...s, minutes: m } : k === i + 1 ? { ...s, minutes: sum - m } : s));
}

/**
 * A pointer on the circle gives a fraction 0..1 that jumps at 12 o'clock. Continue from the last position
 * instead, so dragging past the top stops at the end of the lesson rather than flipping to the other side.
 */
export const unwrap = (fraction: number, last: number) => fraction + Math.round(last - fraction);

// ---------- running ----------
export interface TimerRun {
  v: 1; mode: TimerMode; title: string; templateId?: string;
  /** Copied at the start: nothing done while running changes the template. `ms` = planned length of the stage. */
  stages: (LessonStage & { ms: number })[];
  index: number;
  /** Time already used in stage `index` when `runningSince` was set. */
  stageElapsed: number;
  /** Real clock time (ms) it started or resumed; null = paused. */
  runningSince: number | null;
}

export function startRun(mode: TimerMode, stages: LessonStage[], title: string, templateId: string | undefined, now: number): TimerRun {
  return {
    v: 1, mode, title, ...(templateId ? { templateId } : {}),
    stages: cleanStages(stages).map((s) => ({ ...s, ms: s.minutes * 60_000 })), index: 0, stageElapsed: 0, runningSince: now
  };
}

export interface Position { index: number; /** ms used / left in the stage */ elapsed: number; left: number; ended: boolean }
/** Where the lesson is now. Always computed from the clock, so refresh, minimise and sleep cannot make it drift. */
export function position(run: TimerRun, now: number): Position {
  let index = run.index;
  let elapsed = run.stageElapsed + (run.runningSince === null ? 0 : Math.max(0, now - run.runningSince));
  while (index < run.stages.length && elapsed >= run.stages[index].ms) { elapsed -= run.stages[index].ms; index++; }
  if (index >= run.stages.length) {
    const last = run.stages.length - 1;
    return { index: last, elapsed: run.stages[last].ms, left: 0, ended: true };
  }
  return { index, elapsed, left: run.stages[index].ms - elapsed, ended: false };
}

/** Really counting down now (not paused, not finished). */
export const isRunning = (run: TimerRun | null, now: number): run is TimerRun => !!run && run.runningSince !== null && !position(run, now).ended;

export function pauseRun(run: TimerRun, now: number): TimerRun {
  const p = position(run, now);
  return run.runningSince === null || p.ended ? run : { ...run, index: p.index, stageElapsed: p.elapsed, runningSince: null };
}
export const resumeRun = (run: TimerRun, now: number): TimerRun => (run.runningSince === null && !position(run, now).ended ? { ...run, runningSince: now } : run);
/** End the current stage now. After the last stage the lesson is finished. A paused timer stays paused. */
export function skipStage(run: TimerRun, now: number): TimerRun {
  const p = position(run, now);
  if (p.ended) return run;
  const last = p.index === run.stages.length - 1;
  return { ...run, index: last ? p.index : p.index + 1, stageElapsed: last ? run.stages[p.index].ms : 0, runningSince: run.runningSince === null ? null : now };
}

export const canAddMinute = (run: TimerRun, now: number) => run.stages[position(run, now).index].minutes < MAX_MINUTES;
/** One minute more for the current stage. After the end it reopens the last stage and the timer runs again. */
export function addMinute(run: TimerRun, now: number): TimerRun {
  const p = position(run, now);
  if (!canAddMinute(run, now)) return run;
  return {
    ...run, stages: run.stages.map((s, i) => (i === p.index ? { ...s, minutes: s.minutes + 1, ms: s.ms + 60_000 } : s)),
    index: p.index, stageElapsed: p.elapsed, runningSince: p.ended || run.runningSince !== null ? now : null
  };
}
/** Back to the start of the current stage or of the whole lesson, with today's lengths. A paused timer stays paused; a finished one runs again. */
export function restartRun(run: TimerRun, what: 'stage' | 'all', now: number): TimerRun {
  const p = position(run, now);
  return { ...run, index: what === 'all' ? 0 : p.index, stageElapsed: 0, runningSince: p.ended || run.runningSince !== null ? now : null };
}

/**
 * Editing while the timer runs. `edited` = the stages that were not finished when the editor opened, as changed since.
 * The timer went on meanwhile: stages finished by now are locked, and the running one always comes first.
 * `current` is undefined when the running stage was removed in the editor (it was still a later one then).
 */
export function mergeEdit(run: TimerRun, edited: LessonStage[], now: number): { done: TimerRun['stages']; current?: LessonStage; rest: LessonStage[]; minMinutes: number } {
  const p = position(run, now);
  const done = run.stages.slice(0, p.index);
  const cur = run.stages[p.index].id;
  const locked = new Set([...done.map((s) => s.id), cur]);
  return { done, current: edited.find((s) => s.id === cur), rest: edited.filter((s) => !locked.has(s.id)), minMinutes: Math.max(MIN_MINUTES, Math.ceil(p.elapsed / 60_000)) };
}
export function applyEdit(run: TimerRun, edited: LessonStage[], now: number): TimerRun {
  const p = position(run, now);
  const { done, current, rest, minMinutes } = mergeEdit(run, edited, now);
  if (!current && !rest.length) return run;
  const timed = (s: LessonStage) => { const minutes = clampMin(s.minutes); return { ...s, minutes, ms: minutes * 60_000 }; };
  const open = current ? [timed({ ...current, minutes: Math.max(minMinutes, current.minutes) }), ...rest.map(timed)] : rest.map(timed);
  return { ...run, stages: [...done, ...open], index: done.length, stageElapsed: current ? p.elapsed : 0, runningSince: p.ended || run.runningSince !== null ? now : null };
}

/** Sounds still to come: how long from now each stage ends. The last one is the end of the lesson. Empty when paused or finished. */
export function upcomingEnds(run: TimerRun | null, now: number): { inMs: number; last: boolean }[] {
  if (!isRunning(run, now)) return [];
  const p = position(run, now);
  let at = p.left;
  return run.stages.slice(p.index).map((_, k) => {
    const i = p.index + k;
    if (k) at += run.stages[i].ms;
    return { inMs: at, last: i === run.stages.length - 1 };
  });
}

const pad = (n: number) => String(n).padStart(2, '0');
/** 300000 -> "5:00", 3900000 -> "1:05:00". Rounded up, so it shows 0:00 only at the very end. */
export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

// ---------- stored on this device ----------
export interface TemplateEdit { /** Missing = a new template. */ id?: string; name: string; stages: LessonStage[] }
export interface TimerDraft {
  mode: TimerMode;
  /** "One timer": a list with exactly one stage. Kept apart from `plan`, so switching mode loses nothing. */
  one: LessonStage[];
  plan: LessonStage[];
  /** The template `plan` was opened from. Changing `plan` never changes the template. */
  templateId?: string;
  /** Open template editor. */
  edit?: TemplateEdit;
}

export const emptyDraft = (): TimerDraft => ({ mode: 'plan', one: [newStage([])], plan: [newStage([])] });

const obj = (raw: string | null): Record<string, unknown> | null => {
  try { const p = JSON.parse(raw ?? 'null'); return p && typeof p === 'object' && !Array.isArray(p) ? p : null; } catch { return null; }
};

export function parseDraft(raw: string | null): TimerDraft {
  const p = obj(raw);
  if (!p) return emptyDraft();
  const e = p.edit as Partial<TemplateEdit> | undefined;
  return {
    mode: p.mode === 'one' ? 'one' : 'plan',
    one: cleanStages(p.one).slice(0, 1),
    plan: cleanStages(p.plan),
    ...(typeof p.templateId === 'string' ? { templateId: p.templateId } : {}),
    ...(e && typeof e === 'object' ? { edit: { ...(typeof e.id === 'string' ? { id: e.id } : {}), name: typeof e.name === 'string' ? e.name : '', stages: cleanStages(e.stages) } } : {})
  };
}

const okMs = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
/** The running timer, or null when there is none or it cannot be read. */
export function parseRun(raw: string | null): TimerRun | null {
  const p = obj(raw) as Partial<TimerRun> | null;
  if (!p || p.v !== 1 || !Array.isArray(p.stages) || !p.stages.length || !p.stages.every((s) => s && okMs(s.ms) && s.ms > 0)) return null;
  if (!okMs(p.index) || p.index >= p.stages.length || !okMs(p.stageElapsed) || !(p.runningSince === null || okMs(p.runningSince))) return null;
  const clean = cleanStages(p.stages);
  if (clean.length !== p.stages.length) return null;
  return {
    v: 1, mode: p.mode === 'one' ? 'one' : 'plan', title: typeof p.title === 'string' ? p.title : '',
    ...(typeof p.templateId === 'string' ? { templateId: p.templateId } : {}),
    stages: clean.map((s, i) => ({ ...s, ms: p.stages![i].ms })), index: Math.floor(p.index), stageElapsed: p.stageElapsed, runningSince: p.runningSince
  };
}
