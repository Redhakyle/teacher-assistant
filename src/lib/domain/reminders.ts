import type { CalendarItem } from '../db/types';
// Pure date/reminder helpers, shared by the app and the service worker (no database imports here).

export const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const at = (date: string, time = '00:00') => new Date(`${date}T${time}:00`);

/** Weeks of a month view (weeks start on `weekStart`, 0 = Sunday). Each cell is an ISO date; `inMonth` marks the month's own days. */
export function monthGrid(year: number, month: number, weekStart = 0) {
  const first = new Date(year, month, 1, 12);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() - weekStart + 7) % 7));
  const weeks: { date: string; day: number; inMonth: boolean }[][] = [];
  const d = new Date(start);
  do {
    const w = [];
    for (let i = 0; i < 7; i++) { w.push({ date: iso(d), day: d.getDate(), inMonth: d.getMonth() === month }); d.setDate(d.getDate() + 1); }
    weeks.push(w);
  } while (d.getMonth() === month);
  return weeks;
}

export const sortItems = <T extends Pick<CalendarItem, 'date' | 'time'>>(l: T[]) =>
  [...l].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));

/** Items from today on, soonest first. */
export const upcoming = <T extends Pick<CalendarItem, 'date' | 'time'>>(l: T[], now = new Date(), n = Infinity) =>
  sortItems(l.filter((i) => i.date >= iso(now))).slice(0, n);

/**
 * When a reminder fires: "a day before" = 08:00 the day before, "a week before" = 08:00 seven days before.
 * A dated item is also "due" on its own day (from 07:00), so it shows in the in-app banner that morning.
 */
export type ReminderKind = 'day' | 'week' | 'today';
export function triggerTime(date: string, kind: ReminderKind) {
  const d = at(date, kind === 'today' ? '07:00' : '08:00');
  d.setDate(d.getDate() - (kind === 'day' ? 1 : kind === 'week' ? 7 : 0));
  return d;
}

export interface DueReminder { item: CalendarItem; kind: ReminderKind; key: string }
/** Reminders whose time has come and whose item is not over yet (each kind once: the key is used to mark it seen). */
export function dueReminders(items: CalendarItem[], now = new Date()): DueReminder[] {
  const today = iso(now);
  const out: DueReminder[] = [];
  for (const item of items) {
    if (item.deleted || item.date < today) continue;
    const kinds: ReminderKind[] = [...item.notifyBefore, 'today'];
    // Only the latest reached reminder matters (no "a week before" once "a day before" has fired).
    const reached = kinds.filter((k) => triggerTime(item.date, k) <= now).sort((a, b) => +triggerTime(item.date, b) - +triggerTime(item.date, a));
    if (reached.length) out.push({ item, kind: reached[0], key: `${item.id}:${reached[0]}:${item.date}` });
  }
  return sortItems(out.map((r) => ({ ...r, date: r.item.date, time: r.item.time }))).map(({ item, kind, key }) => ({ item, kind, key }));
}


/** Short words for a reminder, used by the service worker (which has no access to the app's i18n). */
export const REMINDER_WORDS = {
  en: { day: 'Tomorrow', week: 'In one week', today: 'Today', open: 'Open the calendar' },
  ar: { day: 'غدًا', week: 'بعد أسبوع', today: 'اليوم', open: 'افتح الرزنامة' }
} as const;

/** "Already notified" keys live in the Cache API so the page and the service worker share them. */
const SEEN_CACHE = 'ta-meta', SEEN_URL = 'ta-notified-reminders';
export async function getNotified(): Promise<Set<string>> {
  try { const r = await (await caches.open(SEEN_CACHE)).match(SEEN_URL); return new Set(r ? ((await r.json()) as string[]) : []); }
  catch { return new Set(); }
}
export async function addNotified(keys: string[], keepFrom: string) {
  try {
    const set = await getNotified();
    keys.forEach((k) => set.add(k));
    // Keys end with the item date; drop ones for days already past.
    const kept = [...set].filter((k) => k.slice(-10) >= keepFrom);
    await (await caches.open(SEEN_CACHE)).put(SEEN_URL, new Response(JSON.stringify(kept), { headers: { 'content-type': 'application/json' } }));
  } catch { /* storage unavailable: worst case a reminder is shown twice */ }
}
