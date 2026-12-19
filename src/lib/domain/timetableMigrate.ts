import { liveQuery } from 'dexie';
import { db } from '../db/db';
import { saveMany } from '../db/repo';
import type { PrivateStudent, SchoolClass, TimetableSession } from '../db/types';
import { nextPresetColor, toMin, todayAlgiers } from './schedule';

/**
 * Update 6 load-time fixes. Both are idempotent and deterministic (same data -> same result on every
 * device), so they can run on every start and after every sync pull. Never overwrite existing data.
 */

const byAge = <T extends { createdAt: number; id: string }>(a: T, b: T) => a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** Give every class and VIP student without a color a distinct preset. Returns how many were colored. */
export async function ensureClassColors(): Promise<number> {
  const classes = (await db.classes.toArray()).filter((c) => !c.deleted).sort(byAge);
  const vips = (await db.privateStudents.toArray()).filter((p) => !p.deleted).sort(byAge);
  const used = [...classes, ...vips].map((r) => r.color).filter(Boolean) as string[];
  const newClasses: SchoolClass[] = [], newVips: PrivateStudent[] = [];
  for (const c of classes) if (!c.color) { const color = nextPresetColor(used); used.push(color); newClasses.push({ ...c, color }); }
  for (const p of vips) if (!p.color) { const color = nextPresetColor(used); used.push(color); newVips.push({ ...p, color }); }
  if (newClasses.length) await saveMany<SchoolClass>('classes', newClasses);
  if (newVips.length) await saveMany<PrivateStudent>('privateStudents', newVips);
  return newClasses.length + newVips.length;
}

export const slotSessionId = (slotId: string) => `tts_${slotId}`;
export const vipSessionId = (studentId: string, index: number) => `tts_${studentId}_${index}`;

/**
 * Convert the old weekly timetable into sessions: each live `timetableSlots` row and each VIP
 * `schedule` entry becomes a weekly session with a fixed id, created only if that id does not exist yet
 * (deleted ones included, so a session the teacher deleted never comes back). The old rows are NOT
 * changed or deleted: they stay as the backup until the teacher confirms. Returns how many were created.
 * Series start on the date the old entry was made (Algiers). A VIP time with no end lasts 60 minutes.
 */
export async function ensureSessionsFromSlots(): Promise<number> {
  const have = new Set((await db.timetableSessions.toCollection().primaryKeys()) as string[]);
  const out: Omit<TimetableSession, 'updatedAt'>[] = [];
  const add = (id: string, classId: string, weekday: number, start: string, end: string | undefined, createdAt: number, extra: Partial<TimetableSession>) => {
    if (have.has(id)) return;
    const startMin = toMin(start);
    let endMin = end ? toMin(end) : NaN;
    if (Number.isNaN(startMin) || !(weekday >= 0 && weekday <= 6)) return;
    if (Number.isNaN(endMin) || endMin <= startMin) endMin = Math.min(startMin + 60, 24 * 60 - 1);
    const startDate = todayAlgiers(createdAt || Date.now());
    out.push({ id, classId, weekday, startMin, endMin, recurrence: { type: 'weekly', startDate }, exceptions: {}, createdAt: Date.now(), ...extra });
    have.add(id);
  };
  for (const s of await db.timetableSlots.toArray()) {
    if (s.deleted) continue;
    add(slotSessionId(s.id), s.classId, s.day, s.start, s.end, s.createdAt,
      { ...(s.groupId ? { groupId: s.groupId } : {}), ...(s.room ? { room: s.room } : {}) });
  }
  for (const p of await db.privateStudents.toArray()) {
    if (p.deleted) continue;
    (p.schedule ?? []).forEach((e, i) => add(vipSessionId(p.id, i), p.id, e.day, e.time, e.end, p.createdAt, {}));
  }
  if (out.length) await saveMany<TimetableSession>('timetableSessions', out);
  return out.length;
}

/** Both fixes, in order. Safe to call often. */
export async function ensureTimetableData() {
  return { colored: await ensureClassColors(), sessions: await ensureSessionsFromSlots() };
}

/**
 * Run `ensureTimetableData` whenever rows that may need it appear (first load, sync pull, restore,
 * a new class / VIP student / slot / schedule time). Debounced; extra runs do nothing.
 */
export function watchTimetableData(delayMs = 2000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return liveQuery(async () => [
    await db.classes.count(),
    (await db.privateStudents.toArray()).reduce((n, p) => n + 1 + (p.schedule?.length ?? 0) + (p.color ? 0 : 1), 0),
    await db.timetableSlots.count(),
    await db.classes.filter((c) => !c.color).count()
  ].join()).subscribe({
    next: () => { clearTimeout(timer); timer = setTimeout(() => { ensureTimetableData().catch(console.error); }, delayMs); },
    error: (e) => console.error(e)
  });
}
