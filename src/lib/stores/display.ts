import { writable } from 'svelte/store';
import { STUDENT_SORTS, type StudentSort } from '../domain/studentOrder';

// Display preferences for THIS device only (localStorage). Never written to Dexie or Firebase,
// so each phone/computer keeps its own choice. Add new fields here with a safe default.
export const DISPLAY_KEY = 'ta.display.v1';

export interface DisplayPrefs {
  /** Show the photo / initials circle next to student names. */
  showAvatars: boolean;
  /**
   * Mirror lists and tables (names and numbers swap sides) compared with what the current language
   * shows. Pure layout: never changes the language, and changing the language never changes it.
   */
  flipLists: boolean;
  /**
   * How student lists are shown: 'list' = class list order (pasted/added order), 'az' / 'za' = by name.
   * Display only: never rewrites the students' `order`.
   */
  studentSort: StudentSort;
}

export const DEFAULT_DISPLAY: DisplayPrefs = { showAvatars: true, flipLists: false, studentSort: 'list' };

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
      if (!STUDENT_SORTS.includes(out.studentSort)) out.studentSort = DEFAULT_DISPLAY.studentSort;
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

/**
 * Direction lists and tables are laid out in: the language direction, reversed when "Flip list layout"
 * is on. Same rule as the CSS variable --list-dir in base.css (used by every `.flip-list` container).
 */
export function listDir(docDir: 'ltr' | 'rtl', flip: boolean): 'ltr' | 'rtl' {
  return flip ? (docDir === 'rtl' ? 'ltr' : 'rtl') : docDir;
}

/** Current visual direction of lists (for keyboard arrows: in 'rtl' the Right arrow points to the row start). */
export function currentListDir(): 'ltr' | 'rtl' {
  if (typeof document === 'undefined') return 'ltr';
  const root = document.documentElement;
  return listDir(root.dir === 'rtl' ? 'rtl' : 'ltr', root.dataset.flip === 'true');
}

// <html data-flip="true|false"> drives the CSS (base.css "Flip list layout"). Set as soon as this module
// loads (before the app mounts, so no flash) and on every change. Separate from applyDocumentPrefs:
// the document direction still comes only from the language.
if (typeof document !== 'undefined') {
  display.subscribe((d) => { document.documentElement.dataset.flip = String(d.flipLists); });
}

// Keep other open tabs of the app in step.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === DISPLAY_KEY) display.set(read()); });
}
