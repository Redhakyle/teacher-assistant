import { db } from '../db/db';
import type { TermData } from './analytics';
import { COMPARE_SORTS, type CompareSort } from './compare';

/**
 * Read (never write) one class's marks and CA data for one term from the local database.
 * Same queries as the Results overview. Works offline; nothing is sent anywhere.
 */
export async function loadTermData(classId: string, semesterId: string): Promise<TermData> {
  if (!classId || !semesterId) return { items: [], entries: [], events: [], records: [], bases: [] };
  const items = (await db.gradedItems.where('[classId+semesterId]').equals([classId, semesterId]).toArray()).filter((i) => !i.deleted);
  const entries = items.length ? (await db.gradeEntries.where('itemId').anyOf(items.map((i) => i.id)).toArray()).filter((e) => !e.deleted) : [];
  const events = (await db.assessmentEvents.where('[classId+semesterId]').equals([classId, semesterId]).toArray()).filter((e) => !e.deleted);
  const records = (await db.attendanceRecords.where('[classId+semesterId+date]').between([classId, semesterId, ''], [classId, semesterId, '￿']).toArray()).filter((r) => !r.deleted);
  const bases = (await db.caBases.where('[classId+semesterId]').equals([classId, semesterId]).toArray()).filter((b) => !b.deleted);
  return { items, entries, events, records, bases };
}

/** Several classes at once (compare view): classId -> its term data. Read only. */
export async function loadManyTermData(classIds: readonly string[], semesterId: string): Promise<Map<string, TermData>> {
  const ids = [...new Set(classIds)];
  const all = await Promise.all(ids.map((c) => loadTermData(c, semesterId)));
  return new Map(ids.map((c, i) => [c, all[i]]));
}

/** One class, several terms (progress across terms): semesterId -> its term data. Read only. */
export async function loadTermsData(classId: string, semesterIds: readonly string[]): Promise<Map<string, TermData>> {
  const ids = [...new Set(semesterIds)];
  const all = await Promise.all(ids.map((s) => loadTermData(classId, s)));
  return new Map(ids.map((s, i) => [s, all[i]]));
}

// ---------------------------------------------------------------- last selection (this device only)

/** localStorage key: device-only, never synced (like `ta.display.v1`). */
export const ANALYTICS_KEY = 'ta.analytics.v1';

/**
 * `sel`: 'c:<classId>' (whole class), 'g:<groupId>' (one sub-group), 'p:<privateStudentId>', or ''.
 * `term`: semester index 1..3 of the current school year, 0 = follow the current semester.
 */
export interface AnalyticsPrefs {
  sel: string; term: 0 | 1 | 2 | 3;
  /** Phase 3 (optional, older saved prefs lack them): single class or compare view. */
  mode: 'single' | 'compare' | 'progress';
  /** Compare: selected 'c:'/'g:'/'p:' ids, the assessment key ('test:1', 'ca', 'ca:attendance'…), the sort. */
  cmp: string[]; cmpKey: string; cmpSort: CompareSort;
  /** Phase 4 (optional): progress inside one term, or one assessment key across the 3 terms. */
  progScope: 'term' | 'terms'; progKey: string;
}
export const DEFAULT_ANALYTICS: AnalyticsPrefs = { sel: '', term: 0, mode: 'single', cmp: [], cmpKey: '', cmpSort: 'name', progScope: 'term', progKey: '' };

export function parseAnalyticsPrefs(raw: string | null): AnalyticsPrefs {
  const out = { ...DEFAULT_ANALYTICS, cmp: [] as string[] };
  if (!raw) return out;
  try {
    const p = JSON.parse(raw);
    if (p && typeof p.sel === 'string' && /^([cgp]:.+)?$/.test(p.sel) && p.sel.length < 200) out.sel = p.sel;
    if ([0, 1, 2, 3].includes(p?.term)) out.term = p.term;
    if (p?.mode === 'compare' || p?.mode === 'progress') out.mode = p.mode;
    if (Array.isArray(p?.cmp)) out.cmp = [...new Set(p.cmp.filter((x: unknown) => typeof x === 'string' && /^[cgp]:.+$/.test(x) && x.length < 200) as string[])].slice(0, 200);
    if (typeof p?.cmpKey === 'string' && /^(test|exam|project):\d{1,3}$|^ca(:[a-z]+)?$/.test(p.cmpKey)) out.cmpKey = p.cmpKey;
    if (COMPARE_SORTS.includes(p?.cmpSort)) out.cmpSort = p.cmpSort;
    if (p?.progScope === 'terms') out.progScope = 'terms';
    if (typeof p?.progKey === 'string' && /^(test|exam|project):\d{1,3}$|^ca$/.test(p.progKey)) out.progKey = p.progKey;
  } catch { /* broken JSON: defaults */ }
  return out;
}

export function readAnalyticsPrefs(): AnalyticsPrefs {
  try { return parseAnalyticsPrefs(localStorage.getItem(ANALYTICS_KEY)); } catch { return { ...DEFAULT_ANALYTICS }; }
}
export function writeAnalyticsPrefs(p: AnalyticsPrefs) {
  try { localStorage.setItem(ANALYTICS_KEY, JSON.stringify(p)); } catch { /* private mode / full: ignore */ }
}
