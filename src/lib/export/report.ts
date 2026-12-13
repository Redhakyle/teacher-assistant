/**
 * A neutral report model shared by the Excel and PDF writers. Builders (High School, Private) produce
 * a Report; the writers only lay it out. A Report never mixes High School and Private data: each
 * builder reads only its own section's tables.
 */
export type Cell = string | number | null;

export interface Column {
  label: string;
  /** 'text' aligns with the reading direction; 'num' cells are centred and stored as numbers in Excel. */
  kind: 'text' | 'num';
  /** Relative width (about one unit per character). */
  width?: number;
}

export interface Table {
  heading?: string;
  columns: Column[];
  rows: Cell[][];
  /** Bold rows under the table (averages, totals). */
  footer?: Cell[][];
}

export interface Sheet {
  /** Excel sheet name (max 31 characters, no []:*?/\). */
  name: string;
  title: string;
  meta?: string[];
  tables: Table[];
}

export interface Report {
  /** File name without extension. */
  fileBase: string;
  rtl: boolean;
  landscape?: boolean;
  /** Small line at the bottom of each PDF page (app name, date); page numbers are added after it. */
  footer?: string;
  sheets: Sheet[];
}

/** Round to at most 2 decimals for display and storage (12.333 -> 12.33, 12.5 -> 12.5). */
export const r2 = (x: number) => Math.round(x * 100) / 100;

export function cellText(c: Cell): string {
  if (c === null || c === undefined) return '';
  if (typeof c === 'number') return Number.isFinite(c) ? String(r2(c)) : '';
  return c;
}

/** Safe file name part: keeps Arabic and Latin letters and digits, turns the rest into '-'. */
export function slug(s: string) {
  return s.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'export';
}

/** Excel sheet names: 31 characters max, no []:*?/\ and unique within the workbook. */
export function sheetName(s: string, used: Set<string>) {
  const base = s.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 28) || 'Sheet';
  let name = base, i = 2;
  while (used.has(name.toLowerCase())) name = `${base} ${i++}`;
  used.add(name.toLowerCase());
  return name;
}

export function download(bytes: Uint8Array | string, fileName: string, mime: string) {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "2026-12-13" -> "13/12/2026": the same short date in both languages (Western digits). */
export const dmy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-'); return d && m && y ? `${d}/${m}/${y}` : iso; };
