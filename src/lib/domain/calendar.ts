import { save, patch, softDelete, restore } from '../db/repo';
import type { CalendarItem } from '../db/types';

export type CalType = CalendarItem['type'];
export const CAL_TYPES: CalType[] = ['test', 'exam', 'council', 'deadline', 'reminder'];
/** Each type keeps one colour everywhere (tests/exams match the Tests tile colours). */
export const CAL_TONE: Record<CalType, string> = { test: 'pink', exam: 'lilac', council: 'blue', deadline: 'orange', reminder: 'mint' };
export const CAL_ICON = { test: 'tests', exam: 'exams', council: 'users', deadline: 'clock', reminder: 'bell' } as const;

export const addItem = (i: Omit<CalendarItem, 'id' | 'createdAt' | 'updatedAt'>) => save<CalendarItem>('calendarItems', i);
export const updateItem = (id: string, ch: Partial<CalendarItem>) => patch<CalendarItem>('calendarItems', id, ch);
export async function deleteItem(id: string) { await softDelete('calendarItems', [id]); return () => restore('calendarItems', [id]); }

import { iso, at, pad, sortItems } from './reminders';
export { iso, sortItems, monthGrid, upcoming, triggerTime, dueReminders, type ReminderKind, type DueReminder } from './reminders';

// ---------- .ics export (RFC 5545) so the phone's own calendar can remind too ----------
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Fold lines longer than 75 octets (UTF-8 aware, so Arabic titles stay valid). */
function fold(line: string) {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    const limit = out.length ? 74 : 75;
    if (enc.encode(cur + ch).length > limit) { out.push(cur); cur = ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function buildICS(items: CalendarItem[], opts: { className?: (id: string) => string | undefined; typeName: (t: CalType) => string; now?: Date } ) {
  const now = opts.now ?? new Date();
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Teacher Assistant//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const i of sortItems(items.filter((x) => !x.deleted))) {
    const cls = i.classId ? opts.className?.(i.classId) : undefined;
    const ymd = i.date.replace(/-/g, '');
    L.push('BEGIN:VEVENT', `UID:${i.id}@teacher-assistant`, `DTSTAMP:${stamp(now)}`);
    if (i.time) {
      const end = at(i.date, i.time); end.setHours(end.getHours() + 1);
      L.push(`DTSTART:${ymd}T${i.time.replace(':', '')}00`, `DTEND:${iso(end).replace(/-/g, '')}T${pad(end.getHours())}${pad(end.getMinutes())}00`);
    } else {
      const next = at(i.date); next.setDate(next.getDate() + 1);
      L.push(`DTSTART;VALUE=DATE:${ymd}`, `DTEND;VALUE=DATE:${iso(next).replace(/-/g, '')}`);
    }
    L.push(`SUMMARY:${icsText(i.title + (cls ? ` (${cls})` : ''))}`, `CATEGORIES:${icsText(opts.typeName(i.type))}`);
    for (const k of i.notifyBefore) {
      // All-day items: fire at 08:00 the day / week before (start is midnight, so -16h / -6d16h).
      const trig = i.time ? (k === 'day' ? '-P1D' : '-P7D') : k === 'day' ? '-PT16H' : '-P6DT16H';
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(i.title)}`, `TRIGGER:${trig}`, 'END:VALARM');
    }
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
