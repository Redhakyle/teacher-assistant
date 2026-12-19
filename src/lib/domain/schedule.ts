import type { TimetableSession, SessionException } from '../db/types';

/**
 * Update 6 shared timetable helpers (classes AND VIP). Pure functions, reused by every timetable screen.
 * Dates are 'YYYY-MM-DD' strings in Africa/Algiers. Day arithmetic below works on the calendar date
 * itself (Date.UTC is only a day counter here), never on the device's time zone.
 */

/** 12 colorblind-friendly presets (Okabe-Ito + Paul Tol). Order = the order new classes receive them. */
export const PRESET_COLORS = [
  '#0072B2', // blue
  '#E69F00', // orange
  '#009E73', // bluish green
  '#CC79A7', // reddish purple
  '#56B4E9', // sky blue
  '#D55E00', // vermillion
  '#F0E442', // yellow
  '#332288', // indigo
  '#882255', // wine
  '#44AA99', // teal
  '#999933', // olive
  '#7F7F7F'  // grey
] as const;

export type ClassKind = 'group' | 'vip';
/** 'group' = a High School `classes` row, 'vip' = a VIP (Private) student row. Kind is derived, never stored. */
export function classKind(id: string, schoolIds: { has(id: string): boolean }, vipIds: { has(id: string): boolean }): ClassKind | undefined {
  if (schoolIds.has(id)) return 'group';
  if (vipIds.has(id)) return 'vip';
  return undefined;
}

// ---------- time ----------
/** "08:30" -> 510. Returns NaN for anything that is not HH:MM within a day. */
export function toMin(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return NaN;
  const h = +m[1], mi = +m[2];
  return h < 24 && mi < 60 ? h * 60 + mi : NaN;
}
/** 510 -> "08:30". */
export const fromMin = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Two time ranges on the same day overlap. Half-open: 8:00-9:00 and 9:00-10:00 only touch, so false. */
export const overlaps = (a: { startMin: number; endMin: number }, b: { startMin: number; endMin: number }) =>
  a.startMin < b.endMin && b.startMin < a.endMin;

// ---------- dates ----------
const ALGIERS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Today's date in Algiers, 'YYYY-MM-DD'. */
export const todayAlgiers = (now: Date | number = new Date()) => ALGIERS.format(now);

const dayNum = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) / 86400000; };
const fromDayNum = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromDayNum(dayNum(d) + n);
/** 0 = Sunday. */
export const weekdayOf = (d: string) => ((dayNum(d) + 4) % 7 + 7) % 7;
/** First day of the week containing `d`, the week starting on `weekStart` (0 = Sunday). */
export const startOfWeek = (d: string, weekStart = 0) => addDays(d, -((weekdayOf(d) - weekStart + 7) % 7));

// ---------- occurrences ----------
export interface Occurrence {
  sessionId: string; classId: string; groupId?: string;
  date: string; weekday: number; startMin: number; endMin: number;
  room?: string; notes?: string;
  /** This date has its own change (time/room/notes) or is cancelled. */
  changed: boolean; cancelled: boolean;
  session: TimetableSession;
}

const isCancel = (e?: SessionException): e is { cancelled: true } => !!e && 'cancelled' in e && e.cancelled === true;

/**
 * Every occurrence of `sessions` between `from` and `to` (both inclusive), sorted by date then start.
 * Weekly series run from `startDate` to `endDate` (inclusive) on `weekday`; 'once' sessions on their date.
 * Exceptions change or cancel one date. Cancelled dates are left out unless `includeCancelled`.
 * Deleted sessions are skipped.
 */
export function expandOccurrences(sessions: TimetableSession[], from: string, to: string, opts: { includeCancelled?: boolean } = {}): Occurrence[] {
  const out: Occurrence[] = [];
  const f = dayNum(from), t = dayNum(to);
  for (const s of sessions) {
    if (s.deleted) continue;
    const dates: string[] = [];
    const r = s.recurrence;
    if (r.type === 'once') {
      const n = dayNum(r.date);
      if (n >= f && n <= t) dates.push(r.date);
    } else {
      const lo = Math.max(f, dayNum(r.startDate));
      const hi = Math.min(t, r.endDate ? dayNum(r.endDate) : t);
      // first day >= lo on the session's weekday
      let n = lo + ((s.weekday - ((lo + 4) % 7 + 7) % 7) + 7) % 7;
      for (; n <= hi; n += 7) dates.push(fromDayNum(n));
    }
    for (const date of dates) {
      const ex = s.exceptions?.[date];
      const cancelled = isCancel(ex);
      if (cancelled && !opts.includeCancelled) continue;
      const ch = ex && !cancelled ? (ex as Exclude<SessionException, { cancelled: true }>) : {};
      out.push({
        sessionId: s.id, classId: s.classId, groupId: s.groupId, date, weekday: weekdayOf(date),
        startMin: ch.startMin ?? s.startMin, endMin: ch.endMin ?? s.endMin,
        room: ch.room ?? s.room, notes: ch.notes ?? s.notes,
        changed: !!ex, cancelled, session: s
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin || a.endMin - b.endMin);
}

// ---------- colors ----------
function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Bad color: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string) { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
/** WCAG contrast ratio between two colors (1 to 21). */
export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Text color to put on a background: black or white, whichever contrasts more (WCAG). */
export const textColorFor = (bg: string) => (contrastRatio(bg, '#000000') >= contrastRatio(bg, '#ffffff') ? '#000000' : '#ffffff');

function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const fn = (v: number) => (v > 216 / 24389 ? Math.cbrt(v) : (24389 / 27 * v + 16) / 116);
  const [fx, fy, fz] = [fn(X), fn(Y), fn(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
/** Perceptual distance (CIE76 ΔE in CIELAB). ~0 same, <10 look alike, >40 clearly different. */
export function colorDistance(a: string, b: string) {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * Next preset for a new class: the first preset nobody uses; when all are used, the least used one
 * (ties: preset order). Deterministic, so two devices pick the same.
 */
export function nextPresetColor(used: (string | undefined)[]): string {
  const count = new Map<string, number>(PRESET_COLORS.map((c) => [c, 0]));
  for (const u of used) { const k = u?.toUpperCase(); if (k && count.has(k)) count.set(k, count.get(k)! + 1); }
  let best: string = PRESET_COLORS[0], n = Infinity;
  for (const c of PRESET_COLORS) if (count.get(c)! < n) { best = c; n = count.get(c)!; }
  return best;
}

// ---------- form helpers (P2) ----------
/** A full "#rrggbb" hex color (what is stored). */
export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s.trim());

/** Below this ΔE two class colors are hard to tell apart in the timetable. The 12 presets are all further apart. */
export const SIMILAR_COLOR = 15;

/** Other classes whose color is the same as or very close to `color` (closest first). */
export function similarColors<T extends { id: string; color?: string }>(color: string, others: T[], selfId?: string): T[] {
  if (!isHex(color)) return [];
  return others
    .filter((o) => o.id !== selfId && o.color && isHex(o.color))
    .map((o) => ({ o, d: colorDistance(color, o.color!) }))
    .filter((x) => x.d < SIMILAR_COLOR)
    .sort((a, b) => a.d - b.d)
    .map((x) => x.o);
}

export interface Conflict { session: TimetableSession; startMin: number; endMin: number; /** Set when the clash is on one date only. */ date?: string }
type Candidate = Pick<TimetableSession, 'weekday' | 'startMin' | 'endMin' | 'recurrence'> & { id?: string; exceptions?: TimetableSession['exceptions'] };

/**
 * Sessions that would overlap `c` (same weekday, overlapping times, date ranges that meet).
 * Weekly vs weekly: compared on the series times. When either side is one date, the other side's
 * occurrence on that date is used (so a cancelled or moved date does not count).
 */
export function findConflicts(c: Candidate, sessions: TimetableSession[]): Conflict[] {
  const out: Conflict[] = [];
  const self: TimetableSession = { id: c.id ?? '__new__', classId: '', createdAt: 0, updatedAt: 0, exceptions: {}, ...c } as TimetableSession;
  for (const s of sessions) {
    if (s.deleted || s.id === c.id) continue;
    const a = self.recurrence, b = s.recurrence;
    if (a.type === 'weekly' && b.type === 'weekly') {
      if (s.weekday !== c.weekday || !overlaps(c, s)) continue;
      if (a.startDate <= (b.endDate ?? '9999-12-31') && b.startDate <= (a.endDate ?? '9999-12-31')) out.push({ session: s, startMin: s.startMin, endMin: s.endMin });
      continue;
    }
    const date = a.type === 'once' ? a.date : (b as { date: string }).date;
    const mine = expandOccurrences([self], date, date)[0];
    const theirs = expandOccurrences([s], date, date)[0];
    if (mine && theirs && overlaps(mine, theirs)) out.push({ session: s, startMin: theirs.startMin, endMin: theirs.endMin, date });
  }
  return out.sort((x, y) => x.startMin - y.startMin);
}

// ---------- day layout (P3) ----------
export interface Placed<T> { item: T; col: number; cols: number }
/**
 * Side-by-side layout for one day column. Items that overlap (directly or through a chain) form a
 * cluster; inside it each item takes the first free lane, and every item of the cluster shares the
 * cluster's lane count, so blocks never sit on top of each other. Touching times (9:00 end, 9:00 start)
 * do not overlap. Output keeps the input sorted by start, then end.
 */
export function layoutDay<T extends { startMin: number; endMin: number }>(items: T[]): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const out: Placed<T>[] = [];
  let cluster: Placed<T>[] = [], laneEnds: number[] = [], clusterEnd = -Infinity;
  const flush = () => { for (const p of cluster) p.cols = laneEnds.length; cluster = []; laneEnds = []; };
  for (const item of sorted) {
    if (item.startMin >= clusterEnd) { flush(); clusterEnd = -Infinity; }
    let col = laneEnds.findIndex((end) => end <= item.startMin);
    if (col < 0) { col = laneEnds.length; laneEnds.push(item.endMin); } else laneEnds[col] = item.endMin;
    const p = { item, col, cols: 1 };
    cluster.push(p); out.push(p);
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flush();
  return out;
}

/** The days of a week starting on `weekStart`, as 'YYYY-MM-DD', for the week that contains `d`. */
export const weekDates = (d: string, weekStart = 0) => { const s = startOfWeek(d, weekStart); return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(s, i)); };
