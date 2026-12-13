import { zip } from './zip';
import { cellText, sheetName, type Cell, type Report, type Table } from './report';

/**
 * Small .xlsx (Office Open XML) writer: one worksheet per report sheet, inline strings, bold headers,
 * column widths, frozen-free simple layout. In Arabic the sheet is right-to-left (`rightToLeft="1"`,
 * column A on the right) and text cells use right alignment with right-to-left reading order.
 */
/**
 * Unicode isolates (FSI/LRI/RLI ... PDI, used around names and numbers) are turned into the older
 * embeddings (LRE/RLE ... PDF) that every Excel version understands, so "2026-2027" after Arabic text
 * keeps its order. FSI takes the direction of its first strong letter.
 */
function embeddings(s: string) {
  return s.replace(/\u2068([^\u2066-\u2069]*)\u2069/g, (_, inner: string) => {
    const m = inner.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]|[A-Za-z\u00C0-\u02AF]/);
    return (m && /[^A-Za-z\u00C0-\u02AF]/.test(m[0]) ? '\u202B' : '\u202A') + inner + '\u202C';
  }).replace(/\u2066/g, '\u202A').replace(/\u2067/g, '\u202B').replace(/[\u2068]/g, '\u202A').replace(/\u2069/g, '\u202C');
}
const esc = (s: string) =>
  // Control characters are not allowed in XML.
  embeddings(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function colName(i: number) {
  let s = '';
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

// Style ids (cellXfs order below).
const S = { text: 1, num: 2, head: 3, title: 4, meta: 5, heading: 6, footText: 7, footNum: 8 } as const;

function styles(rtl: boolean) {
  const side = rtl ? 'right' : 'left';
  const ro = rtl ? ' readingOrder="2"' : '';
  const al = (h: string, wrap = false) => `<alignment horizontal="${h}" vertical="center"${wrap ? ' wrapText="1"' : ''}${ro}/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF5B6360"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3F1EA"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F1EA"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD5D2C8"/></left><right style="thin"><color rgb="FFD5D2C8"/></right><top style="thin"><color rgb="FFD5D2C8"/></top><bottom style="thin"><color rgb="FFD5D2C8"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">${al(side)}</xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">${al('center')}</xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al('center', true)}</xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${al(side)}</xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${al(side)}</xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${al(side)}</xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al(side)}</xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al('center')}</xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function cell(ref: string, v: Cell, style: number) {
  if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${style}"/>`;
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${cellText(v)}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
}

function sheetXml(title: string, meta: string[], tables: Table[], rtl: boolean) {
  const rows: string[] = [];
  const widths: number[] = [];
  const merges: string[] = [];
  let r = 0;
  const maxCols = Math.max(1, ...tables.map((t) => t.columns.length));
  const line = (cells: string, ht?: number) => { r++; rows.push(`<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells}</row>`); };
  const wide = (text: string, style: number, ht?: number) => {
    line(cell(`A${r + 1}`, text, style), ht);
    if (maxCols > 1) merges.push(`A${r}:${colName(maxCols - 1)}${r}`);
  };
  const fit = (i: number, text: string, min = 6) => {
    const len = Math.max(...text.split('\n').map((x) => x.length));
    widths[i] = Math.max(widths[i] ?? min, Math.min(48, len + 2));
  };

  wide(title, S.title, 22);
  for (const m of meta) wide(m, S.meta);
  for (const t of tables) {
    r++; // blank row
    if (t.heading) wide(t.heading, S.heading, 18);
    line(t.columns.map((c, i) => { fit(i, c.label.length > 14 ? c.label.slice(0, 14) : c.label, c.width ?? 6); return cell(`${colName(i)}${r + 1}`, c.label, S.head); }).join(''), 32);
    for (const row of t.rows) {
      line(row.map((v, i) => { fit(i, cellText(v)); return cell(`${colName(i)}${r + 1}`, v, t.columns[i]?.kind === 'num' ? S.num : S.text); }).join(''));
    }
    for (const row of t.footer ?? []) {
      line(row.map((v, i) => { fit(i, cellText(v)); return cell(`${colName(i)}${r + 1}`, v, t.columns[i]?.kind === 'num' && i > 0 ? S.footNum : S.footText); }).join(''));
    }
  }
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}/></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
${cols ? `<cols>${cols}</cols>` : ''}
<sheetData>${rows.join('')}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
</worksheet>`;
}

export function buildXlsx(rep: Report): Uint8Array {
  const used = new Set<string>();
  const names = rep.sheets.map((s) => sheetName(s.name, used));
  const n = rep.sheets.length;
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${rep.sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((nm, i) => `<sheet name="${esc(nm)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rep.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: styles(rep.rtl) },
    ...rep.sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.title, s.meta ?? [], s.tables, rep.rtl) }))
  ];
  return zip(files);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
