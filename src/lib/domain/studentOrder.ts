import { normName } from './names';

/**
 * Student list order (Phase 4).
 *
 * Every student has a permanent `order` number inside its class: the order they were pasted or added.
 * Sorting A→Z / Z→A is only a DISPLAY choice on top of it (device setting `studentSort`) and never
 * rewrites `order`. Anything that maps a plain column of numbers to a class (results paste) must use
 * `getListOrder`, never the display sort.
 *
 * Order comes from the `order` field only: never from object key order, array order after a re-sort,
 * or Firebase key order (Firestore returns documents sorted by id).
 */

export type StudentSort = 'list' | 'az' | 'za';
export const STUDENT_SORTS: StudentSort[] = ['list', 'az', 'za'];

interface Orderable { id: string; name: string; order?: number; createdAt: number; classId?: string }

const hasOrder = (s: Orderable) => typeof s.order === 'number' && Number.isFinite(s.order);

/** Pure list order (pasted/added order). Students without `order` yet go last, oldest first. */
export function compareListOrder(a: Orderable, b: Orderable): number {
  const oa = hasOrder(a) ? a.order! : Infinity, ob = hasOrder(b) ? b.order! : Infinity;
  if (oa !== ob) return oa < ob ? -1 : 1;
  return a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Students in pure list order, whatever the display sort is. Returns a new array. */
export function getListOrder<T extends Orderable>(students: readonly T[]): T[] {
  return [...students].sort(compareListOrder);
}

const collators = new Map<string, Intl.Collator>();
/** Accent- and case-insensitive, numeric ("Student 2" before "Student 10"), Arabic + Latin. */
export function nameCollator(lang = 'en'): Intl.Collator {
  let c = collators.get(lang);
  if (!c) {
    c = new Intl.Collator(lang === 'ar' ? ['ar', 'en'] : [lang, 'ar'], { sensitivity: 'base', numeric: true, ignorePunctuation: true });
    collators.set(lang, c);
  }
  return c;
}

/** Students in the chosen display order. Ties (same name) keep list order. Returns a new array. */
export function sortStudents<T extends Orderable>(students: readonly T[], mode: StudentSort = 'list', lang = 'en'): T[] {
  if (mode !== 'az' && mode !== 'za') return getListOrder(students);
  const coll = nameCollator(lang);
  const dir = mode === 'za' ? -1 : 1;
  return [...students].sort((a, b) => dir * coll.compare(a.name, b.name) || compareListOrder(a, b));
}

/** Highest `order` among the given students (0 if none). */
export function maxOrder(students: readonly Orderable[]): number {
  let m = 0;
  for (const s of students) if (hasOrder(s) && s.order! > m) m = s.order!;
  return m;
}

// The order the app showed students in before Phase 4 (stores/data.ts sorted every roster by this).
const legacyName = new Intl.Collator(['ar', 'en'], { sensitivity: 'base', numeric: true });

/**
 * Give an `order` to students that have none, without touching any student that already has one.
 * - A class where nobody has an order yet (data from before Phase 4, or an old backup): numbered in
 *   the order the app showed them until now (by name), so nothing visibly moves.
 * - A class that already has orders (e.g. a student added by an older app version on another
 *   device): the newcomers are appended after the current last one, oldest first.
 * Pure: returns the `{ id, order }` to save.
 */
export function planMissingOrders(students: readonly (Orderable & { classId: string })[]): { id: string; order: number }[] {
  const byClass = new Map<string, (Orderable & { classId: string })[]>();
  for (const s of students) (byClass.get(s.classId) ?? byClass.set(s.classId, []).get(s.classId)!).push(s);
  const out: { id: string; order: number }[] = [];
  for (const list of byClass.values()) {
    const missing = list.filter((s) => !hasOrder(s));
    if (!missing.length) continue;
    const fresh = missing.length === list.length;
    missing.sort(fresh
      ? (a, b) => legacyName.compare(a.name, b.name) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)
      : (a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    let next = maxOrder(list);
    for (const s of missing) out.push({ id: s.id, order: ++next });
  }
  return out;
}

/**
 * Re-paste an updated list into a class ("Update order of matching students").
 * New list order = matched students in pasted order, then the class students missing from the paste
 * (in their current list order), then pasted names that matched nobody (in pasted order, to be added
 * as new students). Matching uses `normName` (case, spacing, Arabic letter variants, diacritics);
 * a name pasted twice matches two different students with that name, in list order. Nothing is deleted.
 */
export function planReorder(existing: readonly Orderable[], pasted: readonly string[]): {
  updates: { id: string; order: number }[]; matched: number; missing: number; newNames: string[]; newIdx: number[]; firstNewOrder: number;
} {
  const list = getListOrder(existing);
  const pool = new Map<string, Orderable[]>();
  for (const s of list) (pool.get(normName(s.name)) ?? pool.set(normName(s.name), []).get(normName(s.name))!).push(s);
  const matched: Orderable[] = [];
  const newNames: string[] = [];
  const newIdx: number[] = [];
  pasted.forEach((name, i) => {
    const s = pool.get(normName(name))?.shift();
    if (s) matched.push(s); else { newNames.push(name); newIdx.push(i); }
  });
  const used = new Set(matched.map((s) => s.id));
  const missing = list.filter((s) => !used.has(s.id));
  const final = [...matched, ...missing];
  const updates = final.map((s, i) => ({ id: s.id, order: i + 1 })).filter((u, i) => final[i].order !== u.order);
  return { updates, matched: matched.length, missing: missing.length, newNames, newIdx, firstNewOrder: final.length + 1 };
}

/** Swap a student with its neighbour in list order (Reorder mode). Returns the two `{ id, order }` to save, or [] at an edge. */
export function planMove(classStudents: readonly Orderable[], id: string, delta: -1 | 1): { id: string; order: number }[] {
  const list = getListOrder(classStudents);
  const i = list.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return [];
  const a = list[i], b = list[j];
  // Equal or missing numbers would not swap visibly: fall back to their positions.
  let oa = hasOrder(a) ? a.order! : i + 1, ob = hasOrder(b) ? b.order! : j + 1;
  if (oa === ob) { oa = i + 1; ob = j + 1; }
  return [{ id: a.id, order: ob }, { id: b.id, order: oa }];
}

// ---------- paste parsing ----------

const NUM = '[0-9٠-٩۰-۹]+';
// A row number at the start of a line: "1.", "2)", "(3)", "3 -", "4:", "05" followed by a space, or "4<TAB>".
const ROW_NUM = new RegExp(`^\\s*[([]?${NUM}\\s*(?:[).\\]:\\-–—،]+\\s*|\\t|\\s+)`);
const BULLET = /^\s*[-–—•*·▪●◦]+\s*/;
const MAX_NAME = 80;

export interface ParsedList {
  /** Names in pasted order (duplicates kept). */
  names: string[];
  /** True when every line started with a row number and it was removed. */
  numbersRemoved: boolean;
  /** Names that appear more than once in the paste or already exist in the class (normalized). */
  duplicates: string[];
  /** Names that appear more than once inside the paste itself. */
  repeated: string[];
  /** Column separator found ('tab' | ';' | ',') or null for one name per line. */
  separator: 'tab' | ';' | ',' | null;
}

/**
 * Parse a pasted class list, one student per line, KEEPING the pasted order.
 * Trims spaces, ignores empty lines and lines without letters, accepts tab/semicolon/comma columns
 * (takes the name column = first column with letters), removes a leading row number only when every
 * line has one, keeps duplicates (reported in `duplicates`).
 */
export function parseClassList(text: string, existing: readonly string[] = []): ParsedList {
  let lines = text.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() && /\p{L}/u.test(l));
  // Row numbers ("1.", "2)", "3 -", "4<TAB>"...) are removed only when EVERY line starts with one.
  const numbersRemoved = lines.length > 0 && lines.every((l) => ROW_NUM.test(l) && /\p{L}/u.test(l.replace(ROW_NUM, '')));
  if (numbersRemoved) lines = lines.map((l) => l.replace(ROW_NUM, ''));
  const separator: ParsedList['separator'] = lines.some((l) => l.includes('\t')) ? 'tab'
    : lines.some((l) => l.includes(';')) ? ';'
    : lines.length && lines.every((l) => l.includes(',')) ? ',' : null;
  const split = (l: string) => separator === 'tab' ? l.split('\t') : separator ? l.split(separator) : [l];
  const rows = lines.map(split);

  const names: string[] = [];
  for (const r of rows) {
    const col = r.find((c) => /\p{L}/u.test(c)) ?? '';
    const name = col.replace(BULLET, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    if (name && /\p{L}/u.test(name)) names.push(name);
  }

  const dupOf = (seen: Set<string>) => {
    const dup = new Set<string>(), out: string[] = [];
    for (const n of names) {
      const k = normName(n);
      if (seen.has(k)) { if (!dup.has(k)) { dup.add(k); out.push(n); } }
      else seen.add(k);
    }
    return out;
  };
  return { names, numbersRemoved, duplicates: dupOf(new Set(existing.map(normName))), repeated: dupOf(new Set()), separator };
}
