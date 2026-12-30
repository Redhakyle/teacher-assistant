import { get, writable, type Readable } from 'svelte/store';
import { run } from '../stores/lessonTimer';
import { isRunning, position } from '../domain/lessonTimer';

/** True while the screen is really being kept on (the browser can refuse, e.g. battery saver). */
const held = writable(false);
export const awake: Readable<boolean> = held;

/**
 * Keep the screen on while the timer counts down. The browser drops the lock whenever the app is hidden, so it is
 * asked for again on return. Does nothing where the Screen Wake Lock does not exist. Returns the clean-up.
 */
export function keepAwake(): () => void {
  if (!('wakeLock' in navigator)) return () => {};
  let lock: WakeLockSentinel | null = null;
  let asking = false, off = false;
  let end: ReturnType<typeof setTimeout> | undefined;
  const wanted = () => !off && document.visibilityState === 'visible' && isRunning(get(run), Date.now());

  async function sync() {
    clearTimeout(end);
    const r = get(run);
    if (r && wanted()) {
      // Let the screen sleep again when the lesson ends by itself.
      const p = position(r, Date.now());
      end = setTimeout(sync, p.left + r.stages.slice(p.index + 1).reduce((n, s) => n + s.ms, 0) + 50);
      if (lock || asking) return;
      asking = true;
      try {
        const l = await navigator.wakeLock.request('screen');
        lock = l;
        l.addEventListener('release', () => { if (lock === l) { lock = null; held.set(false); } });
        held.set(!l.released);
        if (l.released) lock = null;
      } catch { /* refused: the timer itself is not affected */ } finally { asking = false; }
      if (!wanted()) sync(); // paused or hidden while the browser was answering
    } else if (lock) {
      const l = lock;
      lock = null;
      held.set(false);
      l.release().catch(() => {});
    }
  }
  const unsub = run.subscribe(() => { sync(); });
  document.addEventListener('visibilitychange', sync);
  return () => { off = true; unsub(); document.removeEventListener('visibilitychange', sync); sync(); };
}
