import { writable } from 'svelte/store';

// Update 6 P3: timetable display choices for THIS device only (localStorage, never synced).
export const TT_VIEW_KEY = 'ta.timetable.v1';

/** 'all' | 'vip' | 'group' | 'class:<id>' (one class or VIP student). */
export type TtFilter = 'all' | 'vip' | 'group' | `class:${string}`;
export interface TtView { mode: 'week' | 'day'; filter: TtFilter }
export const DEFAULT_TT_VIEW: TtView = { mode: 'week', filter: 'all' };

export function parseTtView(raw: string | null): TtView {
  const out = { ...DEFAULT_TT_VIEW };
  if (!raw) return out;
  try {
    const p = JSON.parse(raw);
    if (p?.mode === 'week' || p?.mode === 'day') out.mode = p.mode;
    if (typeof p?.filter === 'string' && (['all', 'vip', 'group'].includes(p.filter) || /^class:.+/.test(p.filter))) out.filter = p.filter;
  } catch { /* keep defaults */ }
  return out;
}

const hasStorage = typeof localStorage !== 'undefined';
export const ttView = writable<TtView>(parseTtView(hasStorage ? localStorage.getItem(TT_VIEW_KEY) : null));
export function updateTtView(patch: Partial<TtView>) {
  ttView.update((v) => {
    const next = { ...v, ...patch };
    try { if (hasStorage) localStorage.setItem(TT_VIEW_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
}
