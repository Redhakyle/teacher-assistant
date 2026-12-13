import { buildICS, type CalType } from '../domain/calendar';
import type { CalendarItem } from '../db/types';

/** Download the reminders as one .ics file. Opening it on the phone adds them to its own calendar, which then notifies. */
export function exportICS(items: CalendarItem[], opts: { className: (id: string) => string | undefined; typeName: (t: CalType) => string }) {
  const blob = new Blob([buildICS(items, opts)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'teacher-assistant-reminders.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return items.length;
}
