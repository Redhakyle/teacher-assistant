/**
 * Paste results from an old list (Excel column, Word table, typed lines): a small parser and a name
 * matcher. Pure functions, no database, so every rule is unit-tested in tests/resultsImport.test.ts.
 *
 * Parsing (one row per line):
 *   - Split on TAB first, then on ";". Without those, the grade is the number at the END of the line and
 *     everything before it is the name ("Ben Ali, 12,5" -> name "Ben Ali", grade 12.5).
 *   - Decimal comma or dot. Arabic-Indic digits become Western digits. BOM, direction marks and
 *     non-breaking spaces are removed. Empty lines are skipped; a first line with no number is a header.
 *   - Absent tokens (abs, غ, -, empty) give an absent row, not an error.
 *   - A column of numbers only (no names) is matched to the class list in its order.
 */

export interface PastedRow {
  /** 1-based line number in the pasted text. */
  line: number;
  raw: string;
  /** Name as pasted ('' in a numbers-only row). */
  name: string;
  /** Grade, or null when absent / empty / not a number. */
  value: number | null;
  absent: boolean;
  /** The grade cell holds text that is not a number or an absent token. */
  bad: boolean;
  /** The text of the grade cell (shown in the preview when it is bad). */
  gradeText: string;
}

export interface ParseResult { rows: PastedRow[]; header: string | null; numbersOnly: boolean }

const ABSENT = new Set(['abs', 'abs.', 'absent', 'absente', 'غ', 'غائب', 'غائبة', 'غياب', '-', '–', '—', '/']);
const NUM = /^[+-]?\d+(?:[.,]\d+)?$/;

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits -> 0-9; Arabic decimal mark ٫ -> '.'. */
export function westernDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

/** Remove BOM, zero-width and direction marks; non-breaking spaces become spaces. Tabs are kept. */
export function cleanLine(s: string): string {
  return westernDigits(s)
    .replace(/[﻿​-‏‪-‮⁦-⁩؜]/g, '')
    .replace(/[    - 　]/g, ' ')
    .trim();
}

export type GradeToken = { kind: 'num'; value: number } | { kind: 'absent' } | { kind: 'bad' };

/** One grade cell: a number (comma or dot), an absent token / empty, or something else (bad). */
export function parseGradeToken(tok: string): GradeToken {
  const t = cleanLine(tok);
  if (t === '' || ABSENT.has(t.toLowerCase())) return { kind: 'absent' };
  if (!NUM.test(t)) return { kind: 'bad' };
  return { kind: 'num', value: Math.round(Number(t.replace(',', '.')) * 100) / 100 };
}

const isGradeLike = (s: string) => parseGradeToken(s).kind !== 'bad';
/** "3. Ali", "3) Ali", "3 - Ali", "3" (row numbering copied with the names) -> "Ali" / "". */
const stripNumbering = (s: string) => s.replace(/^\d{1,3}\s*[.)\-:]?(\s+|$)/, '').trim();
const trimSeps = (s: string) => s.replace(/^[\s,;:|=\-–—]+|[\s,;:|=\-–—]+$/g, '');

/** Split one cleaned line into a name and a grade cell (null = the line holds no grade at all). */
export function splitLine(line: string): { name: string; grade: string | null } {
  const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : null;
  if (sep) {
    const cells = line.split(sep).map((c) => c.trim());
    while (cells.length > 1 && cells[cells.length - 1] === '') cells.pop(); // Excel's empty trailing columns
    if (cells.length === 1) {
      return isGradeLike(cells[0]) && cells[0] !== '' ? { name: '', grade: cells[0] } : { name: stripNumbering(cells[0]), grade: '' };
    }
    const grade = cells.pop()!;
    return { name: stripNumbering(trimSeps(cells.filter(Boolean).join(' '))), grade };
  }
  // No tab / semicolon: the trailing number is the grade ("Ben Ali, 12,5", "Ali 12", "Ali -3").
  const m = line.match(/([+-]?\d+(?:[.,]\d+)?)\s*$/);
  if (m) {
    const before = line.slice(0, m.index);
    return { name: stripNumbering(trimSeps(before)), grade: m[1] };
  }
  // Trailing absent token: "Ali abs", "Ali, غ", "Ali -".
  const parts = line.split(/[\s,]+/).filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  if (ABSENT.has(last.toLowerCase())) {
    const name = trimSeps(line.slice(0, line.lastIndexOf(last)));
    return { name: stripNumbering(name), grade: last };
  }
  return { name: stripNumbering(trimSeps(line)), grade: null };
}

/** Parse the whole pasted text. */
export function parsePaste(text: string): ParseResult {
  const rows: PastedRow[] = [];
  let header: string | null = null;
  let first = true;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((rawLine, i) => {
    const line = cleanLine(rawLine);
    if (!line) return;
    const { name, grade } = splitLine(line);
    const hasDigit = /\d/.test(line);
    const tok = grade === null ? null : parseGradeToken(grade);
    // A first line without any number that is not "Name abs" is a header ("Name<TAB>Mark", "Nom Note").
    if (first && !hasDigit && (tok === null || tok.kind === 'bad')) { first = false; header = line; return; }
    first = false;
    const g = tok ?? { kind: 'absent' as const }; // a name alone = no result (absent / empty)
    rows.push({
      line: i + 1, raw: rawLine, name,
      value: g.kind === 'num' ? g.value : null,
      absent: g.kind === 'absent',
      bad: g.kind === 'bad',
      gradeText: grade ?? ''
    });
  });
  const numbersOnly = rows.length > 0 && rows.every((r) => r.name === '');
  return { rows, header, numbersOnly };
}

// ---------------------------------------------------------------- name matching

/**
 * Normalize a name for comparison: lowercase, no accents or Arabic short vowels, Arabic letter variants
 * unified (أإآٱ -> ا, ى -> ي, ة -> ه, ؤ -> و, ئ -> ي, no tatweel), punctuation removed, spaces collapsed.
 */
export function normalizeName(s: string): string {
  return westernDigits(s)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ـ/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const ratio = (a: string, b: string) => (!a && !b ? 1 : 1 - levenshtein(a, b) / Math.max(a.length, b.length));

/**
 * Similarity 0..1 of two names, independent of word order ("Ali Ben" = "Ben Ali") and tolerant of small
 * spelling differences. Best of: sorted words compared as one string; word-by-word best matches (a pasted
 * name with fewer words scores lower than a full match); words glued together in any rotation
 * ("Benali Mohamed" vs "Mohamed Ben Ali").
 */
export function nameScore(a: string, b: string): number {
  const ta = normalizeName(a).split(' ').filter(Boolean);
  const tb = normalizeName(b).split(' ').filter(Boolean);
  if (!ta.length || !tb.length) return 0;
  const s1 = ratio([...ta].sort().join(' '), [...tb].sort().join(' '));
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const sum = short.reduce((acc, w) => acc + Math.max(...long.map((x) => ratio(w, x))), 0);
  const s2 = 0.5 * (sum / short.length) + 0.5 * (sum / long.length);
  const glued = short.join('');
  let s3 = 0;
  for (let k = 0; k < long.length; k++) s3 = Math.max(s3, ratio(glued, [...long.slice(k), ...long.slice(0, k)].join('')));
  return Math.max(s1, s2, s3);
}

export interface Candidate { id: string; score: number }
export type MatchStatus = 'matched' | 'ambiguous' | 'unmatched';
export interface RowMatch { studentId: string | null; status: MatchStatus; candidates: Candidate[] }

/** Auto-accept only above ACCEPT and clearly ahead (MARGIN) of the second best; under FLOOR = no match. */
export const ACCEPT = 0.88, MARGIN = 0.08, FLOOR = 0.55;

/** Best student for one pasted name. */
export function matchName(name: string, students: { id: string; name: string }[]): RowMatch {
  if (!normalizeName(name)) return { studentId: null, status: 'unmatched', candidates: [] };
  const scored = students.map((s) => ({ id: s.id, score: nameScore(name, s.name) })).sort((x, y) => y.score - x.score);
  const best = scored[0], second = scored[1];
  if (!best || best.score < FLOOR) return { studentId: null, status: 'unmatched', candidates: scored.filter((c) => c.score >= 0.4).slice(0, 3) };
  const candidates = scored.filter((c) => c.score >= Math.max(FLOOR, best.score - 0.2)).slice(0, 4);
  if (best.score >= ACCEPT && (!second || best.score - second.score >= MARGIN)) return { studentId: best.id, status: 'matched', candidates };
  return { studentId: null, status: 'ambiguous', candidates };
}

/**
 * Match every pasted row to a student. Numbers-only paste: row i -> i-th student of `students` (which
 * must be in the app's class-list order); extra rows are unmatched.
 */
export function matchRows(parsed: ParseResult, students: { id: string; name: string }[]): RowMatch[] {
  if (parsed.numbersOnly) {
    return parsed.rows.map((_, i) => (students[i]
      ? { studentId: students[i].id, status: 'matched' as const, candidates: [] }
      : { studentId: null, status: 'unmatched' as const, candidates: [] }));
  }
  return parsed.rows.map((r) => matchName(r.name, students));
}

// ---------------------------------------------------------------- review (preview statuses)

export type RowStatus = 'ok' | 'absent' | 'ignored' | 'unmatched' | 'ambiguous' | 'duplicate' | 'invalid' | 'negative' | 'aboveMax';
/** Red rows block Confirm until fixed or ignored. */
export const RED: RowStatus[] = ['unmatched', 'ambiguous', 'duplicate', 'invalid', 'negative', 'aboveMax'];

export interface ReviewRow {
  /** Student chosen for this row (auto match, or fixed by hand); null = none yet. */
  studentId: string | null;
  /** Auto status from matching (used while no student is chosen). */
  match: MatchStatus;
  ignored: boolean;
  value: number | null;
  absent: boolean;
  bad: boolean;
}

export interface Review {
  statuses: RowStatus[];
  counts: { matched: number; toFix: number; ignored: number };
  /** Students of the class with no row in the paste ("no result", not an error). */
  missing: string[];
  /** Pasted numbers-only count differs from the class size. */
  sizeMismatch: boolean;
}

export function review(rows: ReviewRow[], max: number, classIds: string[], numbersOnly = false): Review {
  const uses = new Map<string, number>();
  for (const r of rows) if (!r.ignored && r.studentId) uses.set(r.studentId, (uses.get(r.studentId) ?? 0) + 1);
  const statuses = rows.map<RowStatus>((r) => {
    if (r.ignored) return 'ignored';
    if (!r.studentId) return r.match === 'ambiguous' ? 'ambiguous' : 'unmatched';
    if ((uses.get(r.studentId) ?? 0) > 1) return 'duplicate';
    if (r.bad) return 'invalid';
    if (r.value !== null && r.value < 0) return 'negative';
    if (r.value !== null && r.value > max) return 'aboveMax';
    return r.value === null ? 'absent' : 'ok';
  });
  const matched = statuses.filter((s) => s === 'ok' || s === 'absent').length;
  const toFix = statuses.filter((s) => RED.includes(s)).length;
  const ignored = statuses.filter((s) => s === 'ignored').length;
  const missing = classIds.filter((id) => !uses.has(id));
  return { statuses, counts: { matched, toFix, ignored }, missing, sizeMismatch: numbersOnly && rows.length !== classIds.length };
}
