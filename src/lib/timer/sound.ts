import { get, writable, type Readable } from 'svelte/store';
import { muted, run } from '../stores/lessonTimer';
import { upcomingEnds } from '../domain/lessonTimer';

/** True while a sound is due but the browser waits for a first tap or click (after a refresh). */
const blocked = writable(false);
export const soundBlocked: Readable<boolean> = blocked;
export const soundSupported = typeof window !== 'undefined' && 'AudioContext' in window;

// [start in s, frequency in Hz, length in s]
type Note = [number, number, number];
/** End of a stage: a two-note bell, twice. */
const STAGE: Note[] = [[0, 880, .5], [.22, 1174.7, .9], [1.1, 880, .5], [1.32, 1174.7, 1.1]];
/** End of the lesson: a longer rising melody, twice. */
const LESSON: Note[] = [0, 1.9].flatMap((d) => [[d, 523.3, .5], [d + .25, 659.3, .5], [d + .5, 784, .5], [d + .75, 1046.5, 1.3]] as Note[]);

/**
 * Plays the sounds on every page of the app. They are placed ahead on the audio clock, because browsers slow down
 * page timers in the background. Returns the clean-up.
 */
export function startSounds(): () => void {
  if (!soundSupported) return () => {};
  let ctx: AudioContext | undefined;
  let out: GainNode | undefined; // everything planned hangs on this node; cutting it cancels all of it
  let base = 0; // audio clock minus real clock when the sounds were placed
  let over = 0; // real time (ms) when the last sound has rung out
  let sleep: ReturnType<typeof setTimeout> | undefined;
  let off = false;

  const offset = () => ctx!.currentTime - Date.now() / 1000;
  function note(at: number, [d, freq, len]: Note) {
    for (const [mult, vol] of [[1, .45], [2, .12]]) {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), t = at + d;
      o.type = 'triangle';
      o.frequency.value = freq * mult;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + .012);
      g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g).connect(out!);
      o.start(t);
      o.stop(t + len + .05);
    }
  }
  function plan() {
    clearTimeout(sleep);
    const ends = off || get(muted) ? [] : upcomingEnds(get(run), Date.now());
    out?.disconnect();
    out = undefined;
    if (!ends.length) {
      blocked.set(false);
      if (ctx?.state === 'running') sleep = setTimeout(() => ctx?.suspend(), 500); // no work for the audio hardware
      return;
    }
    if (!ctx) { ctx = new AudioContext(); ctx.addEventListener('statechange', plan); }
    if (ctx.state !== 'running') { ctx.resume().catch(() => {}); blocked.set(true); return; } // 'statechange' comes back here
    blocked.set(false);
    if (!mine) return; // another tab plays them
    out = ctx.createGain();
    out.connect(ctx.destination);
    base = offset();
    over = Date.now() + ends[ends.length - 1].inMs + 5000;
    for (const e of ends) for (const n of e.last ? LESSON : STAGE) note(ctx.currentTime + e.inMs / 1000, n);
  }
  /** The audio clock stops while the computer sleeps: place the sounds again when the clocks moved apart. Rest after the end. */
  function check() { if (ctx?.state === 'running' && out && (Math.abs(offset() - base) > .25 || Date.now() > over)) plan(); }

  // Two tabs of the app: only the one touched last plays (Web Locks).
  const locks = navigator.locks as LockManager | undefined;
  let mine = !locks;
  let release: (() => void) | undefined;
  let queued = false, stealing = false; // never two requests of the same kind: a tab must not take the lock from itself
  const NAME = 'ta.timer.sound';
  function hold() {
    if (off) return;
    mine = true;
    plan();
    return new Promise<void>((r) => { release = r; });
  }
  const lost = () => { mine = false; plan(); queue(); }; // another tab took it: wait until that one closes
  function queue() {
    if (!locks || queued || off) return;
    queued = true;
    locks.request(NAME, () => { queued = false; return hold(); }).catch(lost);
  }
  function steal() {
    if (!locks || mine || stealing || off) return;
    stealing = true;
    locks.request(NAME, { steal: true }, () => { stealing = false; return hold(); }).catch(lost);
  }
  queue();
  function touch() {
    steal();
    if (get(blocked)) ctx?.resume().catch(() => {});
  }

  const unsubs = [run.subscribe(plan), muted.subscribe(plan)];
  const h = setInterval(check, 2000);
  document.addEventListener('visibilitychange', check);
  addEventListener('pointerdown', touch, true);
  addEventListener('pointerup', touch, true); // on phones a tap counts only when the finger leaves
  addEventListener('keydown', touch, true);
  return () => {
    off = true;
    unsubs.forEach((u) => u());
    clearInterval(h);
    document.removeEventListener('visibilitychange', check);
    removeEventListener('pointerdown', touch, true); removeEventListener('pointerup', touch, true); removeEventListener('keydown', touch, true);
    release?.();
    clearTimeout(sleep);
    ctx?.close().catch(() => {});
  };
}
