import { sortStudents, type StudentSort } from '../domain/studentOrder';
import { db } from '../db/db';
import { CATEGORIES } from '../db/types';
import type { AssessmentEvent, AttendanceRecord, GradedItem, GradeEntry, Student, Group, Category } from '../db/types';
import type { AppSettings } from '../domain/settings';
import { tallyWithAttendance, caMark, attendanceRate } from '../domain/scoring';
import type { Key } from '../i18n';
import { r2, slug, type Cell, type Column, type Report } from './report';

/**
 * High School export: one class (or one group), one semester. One row per student with the five
 * category scores, pluses and minuses, the CA mark, an attendance summary, and every test, exam and
 * project mark in its own column. There is no combined final mark (out of scope by design).
 * Reads High School tables only.
 */
export type Tr = (key: Key, vars?: Record<string, string | number>) => string;

export interface ClassData {
  className: string;
  groupName?: string;
  yearLabel: string;
  /** Teacher-chosen name; empty means the default name for `semesterIndex`. */
  semesterName: string;
  semesterIndex: 1 | 2 | 3;
  students: Pick<Student, 'id' | 'name' | 'groupId'>[];
  groups: Pick<Group, 'id' | 'name'>[];
  events: Pick<AssessmentEvent, 'studentId' | 'category' | 'value'>[];
  records: Pick<AttendanceRecord, 'studentId' | 'status'>[];
  items: Pick<GradedItem, 'id' | 'type' | 'title' | 'date'>[];
  entries: Pick<GradeEntry, 'itemId' | 'studentId' | 'mark' | 'absent'>[];
}

export interface ReportOpts {
  tr: Tr;
  rtl: boolean;
  settings: Pick<AppSettings, 'weights' | 'maxPenalties' | 'rounding' | 'attendanceValues' | 'teacherName'>;
  fmtDate: (iso: string) => string;
  today: string;
}

const avg = (xs: number[]) => (xs.length ? r2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export function classReport(d: ClassData, o: ReportOpts): Report {
  const { tr, settings: s } = o;
  const showGroup = !d.groupName && d.groups.length > 0;
  const groupName = new Map(d.groups.map((g) => [g.id, g.name]));
  const items = [...d.items].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  const maxTotal = CATEGORIES.reduce((a, c) => a + s.weights[c], 0);

  const cols: Column[] = [
    { label: tr('exp.col.name'), kind: 'text', width: 24 },
    ...(showGroup ? [{ label: tr('exp.group'), kind: 'text' as const, width: 8 }] : []),
    ...CATEGORIES.map((c): Column => ({ label: tr('exp.outOf', { label: tr(`cat.${c}` as Key), w: s.weights[c] }), kind: 'num' })),
    { label: tr('exp.col.plus'), kind: 'num' },
    { label: tr('exp.col.minus'), kind: 'num' },
    { label: tr('exp.col.ca', { w: maxTotal }), kind: 'num' },
    { label: tr('exp.col.sessions'), kind: 'num' },
    { label: tr('att.absent'), kind: 'num' },
    { label: tr('att.late'), kind: 'num' },
    { label: tr('att.justified'), kind: 'num' },
    { label: tr('exp.col.attRate'), kind: 'num' },
    ...items.map((it): Column => ({ label: tr('exp.col.item', { title: it.title, date: o.fmtDate(it.date) }), kind: 'num' }))
  ];

  const byStudent = <T extends { studentId: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) (m.get(r.studentId) ?? m.set(r.studentId, []).get(r.studentId)!).push(r);
    return m;
  };
  const ev = byStudent(d.events), rec = byStudent(d.records);
  const marks = new Map(d.entries.map((e) => [`${e.itemId}|${e.studentId}`, e]));
  const absentLabel = tr('att.absent');

  // Numbers kept per column for the averages row.
  const numeric: number[][] = cols.map(() => []);
  const rows: Cell[][] = d.students.map((st) => {
    const e = ev.get(st.id) ?? [], r = rec.get(st.id) ?? [];
    const t = tallyWithAttendance(e as { category: Category; value: number }[], r, s.attendanceValues);
    const m = caMark(t, s);
    const plus = CATEGORIES.reduce((a, c) => a + t[c].plus, 0);
    const minus = CATEGORIES.reduce((a, c) => a + t[c].minus, 0);
    const rate = attendanceRate(r);
    const count = (k: string) => r.filter((x) => x.status === k).length;
    const row: Cell[] = [
      st.name,
      ...(showGroup ? [st.groupId ? groupName.get(st.groupId) ?? '' : ''] : []),
      ...CATEGORIES.map((c) => r2(m.scores[c])),
      plus, minus, r2(m.total),
      r.length, count('absent'), count('late'), count('justified'),
      rate,
      ...items.map((it): Cell => {
        const g = marks.get(`${it.id}|${st.id}`);
        if (!g) return null;
        if (g.absent) return absentLabel;
        return typeof g.mark === 'number' ? g.mark : null;
      })
    ];
    row.forEach((v, i) => { if (typeof v === 'number' && cols[i].kind === 'num') numeric[i].push(v); });
    return row;
  });

  // Averages: category scores, CA, attendance rate and each mark. Counts (pluses, minuses, sessions,
  // absent, late, justified) are left empty in the averages row.
  const firstCount = (showGroup ? 2 : 1) + CATEGORIES.length;
  const countCols = new Set([firstCount, firstCount + 1, firstCount + 3, firstCount + 4, firstCount + 5, firstCount + 6]);
  const footer: Cell[] = cols.map((c, i) => (i === 0 ? tr('dash.caAverage') : c.kind === 'num' && !countCols.has(i) ? avg(numeric[i]) : null));

  const semName = d.semesterName || tr(`sem.default${d.semesterIndex}` as Key);
  const where = d.groupName ? `${d.className} · ${d.groupName}` : d.className;
  const meta = [
    tr('exp.meta.sem', { sem: semName, year: d.yearLabel }),
    tr('exp.meta.count', { n: d.students.length }) + (s.teacherName ? ` · ${tr('exp.meta.teacher', { name: s.teacherName })}` : ''),
    tr('exp.meta.rule', { n: s.maxPenalties.behavior }),
    tr('exp.meta.created', { d: o.fmtDate(o.today) })
  ];
  return {
    fileBase: `${slug(where)}_${slug(semName)}_${o.today}`,
    rtl: o.rtl,
    landscape: true,
    footer: `${tr('app.name')} · ${o.fmtDate(o.today)}`,
    sheets: [{
      name: where,
      // The class name is isolated so an Arabic name in an English title (or the reverse) keeps its order.
      title: `${tr('exp.hsTitle')} · \u2068${where}\u2069`,
      meta,
      tables: [{ columns: cols, rows, footer: d.students.length ? [footer] : [] }]
    }]
  };
}

/** Read one class (optionally one group) and one semester from the local database. */
export async function loadClassData(classId: string, semesterId: string, groupId?: string, sort: StudentSort = 'list', lang = 'en'): Promise<ClassData | null> {
  const alive = <T extends { deleted?: 0 | 1 }>(l: T[]) => l.filter((x) => !x.deleted);
  const cls = await db.classes.get(classId);
  const sem = await db.semesters.get(semesterId);
  if (!cls || !sem) return null;
  const year = await db.schoolYears.get(sem.yearId);
  const groups = alive(await db.groups.where('classId').equals(classId).toArray());
  // Same order as the screens: the device's student sort (class list order by default).
  const students = sortStudents(alive(await db.students.where('classId').equals(classId).toArray())
    .filter((x) => x.active !== false && (!groupId || x.groupId === groupId)), sort, lang);
  const ids = new Set(students.map((x) => x.id));
  const events = alive(await db.assessmentEvents.where('[classId+semesterId]').equals([classId, semesterId]).toArray()).filter((e) => ids.has(e.studentId));
  const records = alive(await db.attendanceRecords.where('[classId+semesterId+date]').between([classId, semesterId, ''], [classId, semesterId, '￿']).toArray()).filter((r) => ids.has(r.studentId));
  const items = alive(await db.gradedItems.where('[classId+semesterId]').equals([classId, semesterId]).toArray());
  const itemIds = items.map((i) => i.id);
  const entries = itemIds.length ? alive(await db.gradeEntries.where('itemId').anyOf(itemIds).toArray()).filter((e) => ids.has(e.studentId)) : [];
  return {
    className: cls.name,
    groupName: groupId ? groups.find((g) => g.id === groupId)?.name : undefined,
    yearLabel: year?.label ?? '',
    semesterName: sem.name,
    semesterIndex: sem.index,
    students, groups, events, records, items, entries
  };
}
