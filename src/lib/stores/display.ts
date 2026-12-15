import { writable } from 'svelte/store';

// Display preferences for THIS device only (localStorage). Never written to Dexie or Firebase,
// so each phone/computer keeps its own choice. Add new fields here with a safe default.
export const DISPLAY_KEY = 'ta.display.v1';

export interface DisplayPrefs {
  /** Show the photo / initials circle next to student names. */
  showAvatars: boolean;
}

export const DEFAULT_DISPLAY: DisplayPrefs = { showAvatars: true };

/** Read a stored value; unknown keys and wrong types fall back to the defaults. */
export function parseDisplay(raw: string | null): DisplayPrefs {
  const out: DisplayPrefs = { ...DEFAULT_DISPLAY };
  if (!raw) return out;
  try {
    const p = JSON.parse(raw);
    if (p && typeof p === 'object') {
      for (const k of Object.keys(DEFAULT_DISPLAY) as (keyof DisplayPrefs)[]) {
        if (typeof p[k] === typeof DEFAULT_DISPLAY[k]) (out as unknown as Record<string, unknown>)[k] = p[k];
      }
    }
  } catch { /* broken JSON: keep defaults */ }
  return out;
}

const hasStorage = typeof localStorage !== 'undefined';
const read = () => parseDisplay(hasStorage ? localStorage.getItem(DISPLAY_KEY) : null);

/** Reactive store: `$display.showAvatars` in components updates live. */
export const display = writable<DisplayPrefs>(read());

export function updateDisplay(patch: Partial<DisplayPrefs>) {
  display.update((d) => {
    const next = { ...d, ...patch };
    try { if (hasStorage) localStorage.setItem(DISPLAY_KEY, JSON.stringify(next)); } catch { /* private mode / full: still applies for this session */ }
    return next;
  });
}

// Keep other open tabs of the app in step.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === DISPLAY_KEY) display.set(read()); });
}
