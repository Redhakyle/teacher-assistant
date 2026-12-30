import { writable, type Writable } from 'svelte/store';
import { addMinute, applyEdit, parseDraft, parseRun, pauseRun, restartRun, resumeRun, skipStage, startRun, type TimerDraft, type TimerMode, type TimerRun } from '../domain/lessonTimer';
import type { LessonStage } from '../db/types';

// Lesson Timer state of THIS device (localStorage, never synced; only templates sync). Kept here and not in the
// screen, because leaving a screen destroys it.
export const DRAFT_KEY = 'ta.timer.draft';
export const RUN_KEY = 'ta.timer.v1';

const has = typeof localStorage !== 'undefined';
function stored<T>(key: string, parse: (raw: string | null) => T): Writable<T> {
  const w = writable<T>(parse(has ? localStorage.getItem(key) : null));
  const put = (v: T) => {
    try { if (has) { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } } catch { /* private mode / full: still works until closed */ }
    return v;
  };
  return { subscribe: w.subscribe, set: (v) => w.set(put(v)), update: (fn) => w.update((v) => put(fn(v))) };
}

/** What is being set up now, saved or not. Survives leaving the screen and closing the app. */
export const draft = stored<TimerDraft>(DRAFT_KEY, parseDraft);
export const updateDraft = (ch: Partial<TimerDraft>) => draft.update((d) => ({ ...d, ...ch }));

/** The running timer, or null. */
export const run = stored<TimerRun | null>(RUN_KEY, parseRun);
export const start = (mode: TimerMode, stages: LessonStage[], title = '', templateId?: string) =>
  run.set(startRun(mode, stages, title, templateId, Date.now()));
export const stop = () => run.set(null);
const change = (fn: (r: TimerRun, now: number) => TimerRun) => { run.update((r) => r && fn(r, Date.now())); tick(); };
export const togglePause = () => change((r, now) => (r.runningSince === null ? resumeRun(r, now) : pauseRun(r, now)));
export const skip = () => change(skipStage);
export const plusMinute = () => change(addMinute);
export const restart = (what: 'stage' | 'all') => change((r, now) => restartRun(r, what, now));
export const saveEdit = (stages: LessonStage[]) => change((r, now) => applyEdit(r, stages, now));

/** No sounds on this device. */
export const MUTE_KEY = 'ta.timer.mute';
export const muted = stored<boolean>(MUTE_KEY, (raw) => raw === 'true');

/** One clock for every view of the timer (main screen, float), so they always show the same second. */
export const now = writable(Date.now());
export const tick = () => now.set(Date.now());

// Another tab of the app started or stopped the timer.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key === RUN_KEY) run.set(parseRun(e.newValue));
  if (e.key === MUTE_KEY) muted.set(e.newValue === 'true');
});
