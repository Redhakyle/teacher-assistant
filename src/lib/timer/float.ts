import { mount, unmount } from 'svelte';
import { get, writable, type Readable } from 'svelte/store';
import { run, tick } from '../stores/lessonTimer';
import FloatView from './FloatView.svelte';

// The small always-on-top window (Document Picture-in-Picture). It belongs to the app and not to the timer screen,
// so it stays open when the teacher moves to another page. The browser closes it when the app is closed or reloaded.
interface DocumentPiP { requestWindow(o: { width: number; height: number }): Promise<Window> }
const api = typeof window === 'undefined' ? undefined : (window as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
export const floatSupported = !!api;

const opened = writable(false);
export const floatOpen: Readable<boolean> = opened;
let win: Window | null = null;
let opening = false;

/** The app's CSS as text. Relative addresses (fonts) are made absolute, because the new window has no folder of its own. */
function copyStyles(to: Document) {
  for (const sheet of document.styleSheets) {
    try {
      const base = sheet.href ?? document.baseURI;
      const el = to.createElement('style');
      el.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n')
        .replace(/url\("(?!data:|blob:|#)([^"]+)"\)/g, (_, u) => `url("${new URL(u, base).href}")`);
      to.head.append(el);
    } catch { /* a style sheet of a browser extension: not ours */ }
  }
}

/** Call directly from a click: browsers refuse otherwise. False = it could not open. */
export async function openFloat(): Promise<boolean> {
  if (!api) return false;
  if (win || opening) return true;
  opening = true;
  let w: Window;
  try { w = await api.requestWindow({ width: 300, height: 380 }); } catch (e) { console.error(e); return false; } finally { opening = false; }
  if (!get(run)) { w.close(); return true; } // stopped meanwhile
  win = w;
  const from = document.documentElement, to = w.document.documentElement;
  // Language, direction and light/dark follow the app, also when changed while the window is open.
  const attrs = () => { for (const a of ['lang', 'dir', 'data-theme']) to.setAttribute(a, from.getAttribute(a) ?? ''); };
  attrs();
  const watch = new MutationObserver(attrs);
  watch.observe(from, { attributes: true, attributeFilter: ['lang', 'dir', 'data-theme'] });
  copyStyles(w.document);
  const view = mount(FloatView, { target: w.document.body });
  // Its own interval: the one of the main window is slowed down while the slides cover the app.
  w.setInterval(tick, 250);
  const unsub = run.subscribe((r) => { if (!r) w.close(); });
  w.addEventListener('pagehide', () => { win = null; opened.set(false); watch.disconnect(); unsub(); unmount(view); }, { once: true });
  opened.set(true);
  return true;
}
export const closeFloat = () => win?.close();
