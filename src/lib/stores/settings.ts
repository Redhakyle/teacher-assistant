import { writable, get } from 'svelte/store';
import { db } from '../db/db';
import { DEFAULT_SETTINGS, type AppSettings } from '../domain/settings';

const PREFS_KEY = 'ta.prefs'; // small mirror read by index.html before first paint (no flash)

export const settings = writable<AppSettings>(loadMirror());
export const settingsReady = writable(false);

function loadMirror(): AppSettings {
  try {
    const m = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...m };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function initSettings() {
  const row = await db.settings.get('app');
  if (row) {
    const { id: _id, updatedAt: _u, ...rest } = row;
    settings.set({ ...DEFAULT_SETTINGS, ...rest });
  }
  settingsReady.set(true);
}

/** Re-read settings after a restore or demo load, and refresh the first-paint mirror. */
export async function reloadSettings() {
  await initSettings();
  const s = get(settings);
  localStorage.setItem(PREFS_KEY, JSON.stringify({ language: s.language, theme: s.theme, teacherName: s.teacherName }));
}

/** Settings are one record (`settings/app`), last-write-wins on updatedAt. */
export async function updateSettings(changes: Partial<AppSettings>) {
  const next = { ...get(settings), ...changes };
  settings.set(next);
  localStorage.setItem(PREFS_KEY, JSON.stringify({ language: next.language, theme: next.theme, teacherName: next.teacherName }));
  const now = Date.now();
  await db.transaction('rw', db.settings, db.outbox, async () => {
    await db.settings.put({ ...next, id: 'app', updatedAt: now });
    await db.outbox.add({ table: 'settings', id: 'app', at: now });
  });
}

/** Apply theme + direction to <html>. */
export function applyDocumentPrefs(s: AppSettings) {
  const html = document.documentElement;
  html.lang = s.language;
  html.dir = s.language === 'ar' ? 'rtl' : 'ltr';
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  html.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111312' : '#F6F3EC');
}
