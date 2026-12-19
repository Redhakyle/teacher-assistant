import Dexie from 'dexie';
import { db, HIGH_SCHOOL_TABLES, SHARED_TABLES, type DataTable } from '../db/db';
import { putAll } from '../db/repo';
import { ulid } from '../db/ulid';
import type { BaseRecord, Student, SeatingLayout, TrashItem, TrashCounts } from '../db/types';

/**
 * "Recently deleted" (Phase 5).
 *
 * Deleting never erases. The rows stay in their own tables, soft-deleted (`deleted: 1`) and tagged with
 * `trashId`, and one `trash` row describes the delete (what, counts, the seats that were emptied). Everything
 * is written in ONE Dexie transaction with its outbox entries (`putAll`), so a closed tab can never leave a
 * half-deleted class; sync then pushes the same rows to the other device.
 *
 * What goes with a student: taps (pluses/minuses), attendance, marks, CA bases, the seat (emptied, the layout
 * stays) and the sub-group membership (kept on the student row, so it comes back with it).
 * What goes with a whole class: its groups, students (with all of the above), tests/exams and their marks,
 * timetable slots, Update 6 timetable sessions (so no orphan session is left), seating layouts and calendar items.
 * What goes with one assessment (Results overview, Phase 6): the test/exam/project, its marks and its linked
 * calendar item. Students and the class are untouched.
 *
 * Restore puts back exactly the rows of the item (by `trashId`), the seats that are still free, and each
 * student's original `order` (renumbered at the end of the list only if a new student now has that number).
 * Items are purged after 30 days (or by "Delete forever"): the item leaves the list and the students' names,
 * notes and photos are erased. Rows are never hard-deleted (the cloud rules forbid it, as before).
 */
export const TRASH_DAYS = 30;
const DAY = 86_400_000;

type Row = BaseRecord & Record<string, unknown>;
export type TrashTarget =
  | { kind: 'students'; classId: string; studentIds: string[] }
  | { kind: 'class'; classId: string }
  | { kind: 'assessment'; classId: string; itemId: string };

export interface TrashPreview { counts: TrashCounts; label: string; names: string[]; studentIds: string[] }

const ALL = () => [...HIGH_SCHOOL_TABLES.map((t) => db.table(t)), ...SHARED_TABLES.map((t) => db.table(t)), db.outbox];
const isLive = (r: { deleted?: 0 | 1 }) => !r.deleted;
const between = (table: DataTable, index: string, id: string) =>
  db.table(table).where(index).between([id, Dexie.minKey], [id, Dexie.maxKey]).toArray() as Promise<Row[]>;

/** Every row that belongs to the target (deleted rows included; callers filter). Table → id → row. */
async function gather(target: TrashTarget, students: Student[]) {
  const out = new Map<DataTable, Map<string, Row>>();
  const add = (t: DataTable, rows: readonly BaseRecord[]) => {
    const m = out.get(t) ?? new Map<string, Row>();
    for (const r of rows) m.set(r.id, r as Row);
    out.set(t, m);
  };
  add('students', students);
  for (const s of students) {
    add('assessmentEvents', await between('assessmentEvents', '[studentId+semesterId]', s.id));
    add('attendanceRecords', await between('attendanceRecords', '[studentId+semesterId]', s.id));
    add('gradeEntries', await db.gradeEntries.where('studentId').equals(s.id).toArray());
    add('caBases', await db.caBases.where('studentId').equals(s.id).toArray());
  }
  if (target.kind === 'assessment') {
    const it = await db.gradedItems.get(target.itemId);
    if (it) add('gradedItems', [it]);
    add('gradeEntries', await db.gradeEntries.where('itemId').equals(target.itemId).toArray());
    add('calendarItems', (await db.calendarItems.toArray()).filter((c) => c.sourceItemId === target.itemId));
  }
  if (target.kind === 'class') {
    const cid = target.classId;
    const cls = await db.classes.get(cid);
    if (cls) add('classes', [cls]);
    add('groups', await db.groups.where('classId').equals(cid).toArray());
    add('assessmentEvents', await between('assessmentEvents', '[classId+semesterId]', cid));
    add('attendanceRecords', await between('attendanceRecords', '[classId+semesterId]', cid));
    add('caBases', await between('caBases', '[classId+semesterId]', cid));
    const items = await between('gradedItems', '[classId+semesterId]', cid);
    add('gradedItems', items);
    const itemIds = items.map((i) => i.id);
    if (itemIds.length) add('gradeEntries', await db.gradeEntries.where('itemId').anyOf(itemIds).toArray());
    add('timetableSlots', await db.timetableSlots.where('classId').equals(cid).toArray());
    add('timetableSessions', await db.timetableSessions.where('classId').equals(cid).toArray());
    add('seatingLayouts', await db.seatingLayouts.where('classId').equals(cid).toArray());
    const idSet = new Set(itemIds);
    add('calendarItems', (await db.calendarItems.toArray()).filter((c) => c.classId === cid || (!!c.sourceItemId && idSet.has(c.sourceItemId))));
  }
  return out;
}

async function targetStudents(target: TrashTarget): Promise<Student[]> {
  if (target.kind === 'assessment') return [];
  const rows = target.kind === 'class'
    ? await db.students.where('classId').equals(target.classId).toArray()
    : (await db.students.bulkGet(target.studentIds)).filter((s): s is Student => !!s);
  return rows.filter(isLive);
}

/** Read-only plan: the live rows that would go, the seats that would be emptied, the counts. */
async function plan(target: TrashTarget) {
  const students = await targetStudents(target);
  const rows = await gather(target, students);
  for (const m of rows.values()) for (const [id, r] of m) if (!isLive(r)) m.delete(id);
  const ids = new Set(students.map((s) => s.id));
  // Seats: for a whole class the layouts go too (seats untouched); for students the seat is emptied.
  const seats: TrashItem['seats'] = [];
  const layouts: SeatingLayout[] = [];
  for (const l of (await db.seatingLayouts.toArray()).filter(isLive)) {
    const mine = l.seats.filter((s) => ids.has(s.studentId));
    if (!mine.length) continue;
    for (const s of mine) seats.push({ layoutId: l.id, index: s.index, studentId: s.studentId });
    if (target.kind === 'students') layouts.push({ ...l, seats: l.seats.filter((s) => !ids.has(s.studentId)) });
  }
  const n = (t: DataTable) => rows.get(t)?.size ?? 0;
  const counts: TrashCounts = {
    students: students.length, attendance: n('attendanceRecords'), events: n('assessmentEvents'),
    marks: n('gradeEntries'), caBases: n('caBases'), seats: seats.length
  };
  if (target.kind === 'class') Object.assign(counts, {
    groups: n('groups'), items: n('gradedItems'), timetable: n('timetableSlots'), sessions: n('timetableSessions'), layouts: n('seatingLayouts'), calendar: n('calendarItems')
  });
  if (target.kind === 'assessment') Object.assign(counts, { items: n('gradedItems'), calendar: n('calendarItems') });
  const cls = await db.classes.get(target.classId);
  const assessment = target.kind === 'assessment' ? rows.get('gradedItems')?.get(target.itemId) : undefined;
  const label = String(assessment ? assessment.title : cls?.name ?? '').slice(0, 80);
  const names = assessment ? [(cls?.name ?? '').slice(0, 120)] : students.slice(0, 3).map((s) => s.name.slice(0, 120));
  return { students, rows, seats, layouts, counts, label, names };
}

/** Counts for the confirmation dialog. Writes nothing. */
export async function previewTrash(target: TrashTarget): Promise<TrashPreview> {
  return db.transaction('r', ALL(), async () => {
    const p = await plan(target);
    return { counts: p.counts, label: p.label, names: p.names, studentIds: p.students.map((s) => s.id) };
  });
}

/**
 * Move the target to Recently deleted, in one transaction. Returns the trash item (null when there was
 * nothing to delete, e.g. the students were already deleted on another device).
 */
export async function moveToTrash(target: TrashTarget): Promise<TrashItem | null> {
  return db.transaction('rw', ALL(), async () => {
    const p = await plan(target);
    if (!p.students.length && target.kind === 'students') return null;
    if (target.kind === 'class' && !p.rows.get('classes')?.size) return null;
    if (target.kind === 'assessment' && !p.rows.get('gradedItems')?.size) return null;
    const now = Date.now();
    const id = ulid(now);
    const changes: { table: DataTable; rows: BaseRecord[] }[] = [];
    for (const [table, m] of p.rows) changes.push({ table, rows: [...m.values()].map((r) => ({ ...r, deleted: 1 as const, trashId: id })) });
    if (p.layouts.length) changes.push({ table: 'seatingLayouts', rows: p.layouts });
    const item: TrashItem = {
      id, createdAt: now, updatedAt: now, deleted: 0, kind: target.kind, classId: target.classId,
      label: p.label, names: p.names, studentIds: p.students.map((s) => s.id), counts: p.counts, seats: p.seats, deletedAt: now,
      ...(target.kind === 'assessment' ? { itemId: target.itemId } : {})
    };
    changes.push({ table: 'trash', rows: [item] });
    await putAll(changes);
    return item;
  });
}

export interface RestoreResult { ok: boolean; students: number; renumbered: boolean; seatsBack: number; seatsMissed: number; classRestored: boolean }

/** Put a Recently deleted item back exactly (one transaction). */
export async function restoreTrash(id: string): Promise<RestoreResult> {
  return db.transaction('rw', ALL(), () => restoreIn(id));
}

async function restoreIn(id: string): Promise<RestoreResult> {
  const res: RestoreResult = { ok: false, students: 0, renumbered: false, seatsBack: 0, seatsMissed: 0, classRestored: false };
  const item = await db.trash.get(id);
  if (!item || item.deleted) return res;
  const students = (await db.students.bulkGet(item.studentIds)).filter((s): s is Student => !!s && s.trashId === id);
  const changes: { table: DataTable; rows: BaseRecord[] }[] = [];

  if (item.kind !== 'class') {
    // The class may be gone since: bring it back first (its own trash item if it has one, else just the row).
    const cids = item.kind === 'assessment' ? [item.classId] : students.map((s) => s.classId);
    for (const cid of new Set(cids)) {
      const cls = await db.classes.get(cid);
      if (!cls?.deleted) continue;
      const owner = cls.trashId ? await db.trash.get(cls.trashId) : undefined;
      if (owner && !owner.deleted) await restoreIn(owner.id);
      else changes.push({ table: 'classes', rows: [unTrash(cls as unknown as Row)] });
      res.classRestored = true;
    }
  }

  const target: TrashTarget = item.kind === 'class' ? { kind: 'class', classId: item.classId }
    : item.kind === 'assessment' ? { kind: 'assessment', classId: item.classId, itemId: item.itemId ?? '' }
    : { kind: 'students', classId: item.classId, studentIds: item.studentIds };
  const all = await gather(target, students);
  const restored = new Map<DataTable, Row[]>();
  for (const [table, m] of all) restored.set(table, [...m.values()].filter((r) => r.trashId === id && r.deleted).map(unTrash));
  const studs = (restored.get('students') ?? []) as unknown as Student[];

  // Order: keep each student's number unless a live student of that class now has it (e.g. a new list was
  // pasted after "Delete all students"); then this item's students go to the end, in their original order.
  for (const cid of new Set(studs.map((s) => s.classId))) {
    const mine = studs.filter((s) => s.classId === cid).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const liveRows = (await db.students.where('classId').equals(cid).toArray()).filter((s) => isLive(s) && s.trashId !== id);
    const taken = new Set(liveRows.map((s) => s.order));
    if (mine.some((s) => typeof s.order === 'number' && taken.has(s.order))) {
      let next = Math.max(0, ...liveRows.map((s) => s.order ?? 0)) + 1;
      for (const s of mine) s.order = next++;
      res.renumbered = true;
    }
  }
  // Sub-group: dropped only if that group no longer exists.
  for (const s of studs) {
    if (!s.groupId) continue;
    const g = await db.groups.get(s.groupId);
    const back = (restored.get('groups') ?? []).some((r) => r.id === s.groupId);
    if (!back && (!g || g.deleted)) delete s.groupId;
  }
  for (const [table, rows] of restored) changes.push({ table, rows });

  // Seats (students only): back on the same seat when it is still free.
  if (item.kind === 'students' && item.seats.length) {
    const byLayout = new Map<string, TrashItem['seats']>();
    for (const s of item.seats) byLayout.set(s.layoutId, [...(byLayout.get(s.layoutId) ?? []), s]);
    for (const [lid, seats] of byLayout) {
      const l = await db.seatingLayouts.get(lid);
      if (!l || l.deleted) { res.seatsMissed += seats.length; continue; }
      const next = [...l.seats];
      for (const s of seats) {
        if (s.index < l.rows * l.cols && !next.some((x) => x.index === s.index || x.studentId === s.studentId)) { next.push({ index: s.index, studentId: s.studentId }); res.seatsBack++; }
        else res.seatsMissed++;
      }
      changes.push({ table: 'seatingLayouts', rows: [{ ...l, seats: next.sort((a, b) => a.index - b.index) } as SeatingLayout] });
    }
  }
  changes.push({ table: 'trash', rows: [{ ...item, deleted: 1, ended: 'restored' } as TrashItem] });
  await putAll(changes);
  res.ok = true;
  res.students = studs.length;
  return res;
}

function unTrash(r: Row): Row {
  const { trashId: _t, ...rest } = r;
  return { ...rest, deleted: 0 } as Row;
}

/** "Delete forever": the item leaves the list; its students' names, notes and photos are erased. */
export async function purgeTrash(id: string): Promise<boolean> {
  return db.transaction('rw', ALL(), async () => {
    const item = await db.trash.get(id);
    if (!item || item.deleted) return false;
    const studs = (await db.students.bulkGet(item.studentIds)).filter((s): s is Student => !!s && s.trashId === id && !!s.deleted);
    const wiped = studs.map((s) => { const { photo: _p, ...rest } = s; return { ...rest, name: '', notes: '' }; });
    await putAll([
      { table: 'students', rows: wiped },
      { table: 'trash', rows: [{ ...item, deleted: 1, ended: 'purged' } as TrashItem] }
    ]);
    return true;
  });
}

/** Days left before an item is purged automatically (0 = due). */
export const daysLeft = (item: Pick<TrashItem, 'deletedAt'>, now = Date.now()) =>
  Math.max(0, Math.ceil((item.deletedAt + TRASH_DAYS * DAY - now) / DAY));

/** Purge items older than 30 days. Never touches younger ones. Returns how many were purged. */
export async function purgeExpired(now = Date.now()): Promise<number> {
  const due = (await db.trash.toArray()).filter((i) => !i.deleted && i.deletedAt + TRASH_DAYS * DAY <= now);
  for (const i of due) await purgeTrash(i.id);
  return due.length;
}
