import { slug, dmy, type Cell, type Column, type Report } from './report';
import { download } from './report';

/**
 * Export of the Marks table: Student name, every test / exam / project column, Continuous Assessment.
 * The same rows feed the Excel file (the app's own .xlsx writer) and the CSV file.
 */
export interface MarksExport {
  className: string;
  /** Group name when the table is filtered to one group. */
  groupName?: string;
  semesterName: string;
  today: string; // YYYY-MM-DD
  rtl: boolean;
  labels: { title: string; student: string; ca: string; average: string; date: string };
  columns: string[]; // test / exam / project titles, in table order
  rows: { name: string; marks: Cell[]; ca: number | null }[];
  averages: (number | null)[]; // one per mark column, then the CA average
}

const fileBase = (e: MarksExport) =>
  ['marks', slug(e.className), ...(e.groupName ? [slug(e.groupName)] : []), e.today].join('_');

export function marksReport(e: MarksExport): Report {
  const columns: Column[] = [
    { label: e.labels.student, kind: 'text', width: 28 },
    ...e.columns.map((c): Column => ({ label: c, kind: 'num', width: Math.max(10, Math.min(20, c.length + 2)) })),
    { label: e.labels.ca, kind: 'num', width: 22 }
  ];
  const where = e.groupName ? `${e.className} · ${e.groupName}` : e.className;
  return {
    fileBase: fileBase(e),
    rtl: e.rtl,
    sheets: [{
      name: e.labels.title,
      title: `${e.labels.title} · ${where}`,
      meta: [e.semesterName, `${e.labels.date}: ${dmy(e.today)}`],
      tables: [{
        columns,
        rows: e.rows.map((r) => [r.name, ...r.marks, r.ca ?? '-']),
        footer: [[e.labels.average, ...e.averages.map((a) => a ?? '')]]
      }]
    }]
  };
}

export async function exportMarksXlsx(e: MarksExport) {
  const { buildXlsx, XLSX_MIME } = await import('./xlsx');
  const rep = marksReport(e);
  const name = `${rep.fileBase}.xlsx`;
  download(buildXlsx(rep), name, XLSX_MIME);
  return name;
}

/** CSV text, UTF-8 with a BOM so Excel shows Arabic and accented names correctly. */
export function marksCsv(e: MarksExport): string {
  const q = (c: Cell) => {
    const s = c === null || c === undefined ? '' : String(c);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    [e.labels.student, ...e.columns, e.labels.ca],
    ...e.rows.map((r) => [r.name, ...r.marks, r.ca ?? '-'])
  ];
  return '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n') + '\r\n';
}

export function exportMarksCsv(e: MarksExport) {
  const name = `${fileBase(e)}.csv`;
  download(marksCsv(e), name, 'text/csv;charset=utf-8');
  return name;
}
