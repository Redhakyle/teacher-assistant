import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { autoDir, visualRuns } from './bidi';
import { cellText, type Cell, type Column, type Report, type Table } from './report';

/**
 * PDF writer (pdf-lib). The Cairo font (Arabic + Latin, SIL Open Font License) is embedded as a subset,
 * so Arabic names render with proper letter shaping on any device. Bidi is handled in ./bidi.
 * In Arabic, tables run right to left: the first column is on the right and text is right-aligned.
 */
export interface PdfFonts { regular: Uint8Array; bold: Uint8Array }

const INK = rgb(0.11, 0.13, 0.12);
const MUTED = rgb(0.36, 0.39, 0.38);
const LINE = rgb(0.84, 0.83, 0.79);
const HEAD = rgb(0.89, 0.95, 0.92);
const ZEBRA = rgb(0.975, 0.97, 0.955);
const FOOT = rgb(0.95, 0.945, 0.92);
const M = 32; // page margin (pt)

type Align = 'start' | 'center' | 'end';

export async function buildPdf(rep: Report, fonts: PdfFonts): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });
  doc.setTitle(rep.sheets[0]?.title ?? rep.fileBase);
  doc.setCreator('Teacher Assistant');
  doc.setProducer('Teacher Assistant');
  doc.setLanguage(rep.rtl ? 'ar' : 'en');

  const [W, H] = rep.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const docDir = rep.rtl ? 'rtl' : 'ltr';
  let page!: PDFPage;
  let y = 0;

  const measure = (text: string, font: PDFFont, size: number) =>
    visualRuns(text, autoDir(text, docDir)).reduce((a, r) => a + font.widthOfTextAtSize(r.text, size), 0);

  /** Draw one line in a box [x, x+w]; 'start' follows the document direction. Too-long text is cut with an ellipsis. */
  function text(p: PDFPage, s: string, x: number, yy: number, w: number, o: { font: PDFFont; size: number; align?: Align; color?: ReturnType<typeof rgb> }) {
    if (!s) return;
    let str = s;
    let tw = measure(str, o.font, o.size);
    if (tw > w + 0.5) {
      const chars = [...str];
      while (chars.length > 1 && tw > w + 0.5) { chars.pop(); str = chars.join('').trimEnd() + '…'; tw = measure(str, o.font, o.size); }
    }
    const align = o.align ?? 'start';
    const startRight = (align === 'start') === rep.rtl;
    let cx = align === 'center' ? x + (w - tw) / 2 : startRight ? x + w - tw : x;
    for (const r of visualRuns(str, autoDir(str, docDir))) {
      p.drawText(r.text, { x: cx, y: yy, size: o.size, font: o.font, color: o.color ?? INK });
      cx += o.font.widthOfTextAtSize(r.text, o.size);
    }
  }

  /** Split a label into at most `max` lines that fit width w. */
  function wrap(s: string, font: PDFFont, size: number, w: number, max = 3) {
    const words = s.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
      const next = cur ? `${cur} ${word}` : word;
      if (!cur || measure(next, font, size) <= w + 0.5) cur = next;
      else { lines.push(cur); cur = word; }
    }
    if (cur) lines.push(cur);
    if (lines.length > max) { lines.length = max; lines[max - 1] += '…'; }
    return lines;
  }

  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };

  function table(t: Table) {
    const avail = W - 2 * M;
    const pad = 4;
    // Pick a font size and column widths that fit the page width.
    let size = 9;
    let widths: number[] = [];
    const natural = (sz: number) => t.columns.map((c: Column, i) => {
      const words = c.label.split(/\s+/).filter(Boolean);
      const head = Math.max(sz * 2.2, ...words.map((wd) => measure(wd, bold, sz)));
      const body = Math.max(0, ...[...t.rows, ...(t.footer ?? [])].map((r) => measure(cellText(r[i]), i === 0 ? reg : reg, sz)));
      const cap = c.kind === 'text' ? 190 : 70;
      return Math.min(cap, Math.max(head, body)) + 2 * pad;
    });
    for (; size >= 6.5; size -= 0.5) {
      widths = natural(size);
      if (widths.reduce((a, b) => a + b, 0) <= avail) break;
    }
    const total = widths.reduce((a, b) => a + b, 0);
    if (total > avail) widths = widths.map((w) => (w * avail) / total);
    else {
      // Give spare room to text columns first (names), then spread it.
      const extra = avail - total;
      const textCols = t.columns.map((c, i) => (c.kind === 'text' ? i : -1)).filter((i) => i >= 0);
      const toText = textCols.length && t.columns.length > 3 ? Math.min(extra, 90) : 0;
      for (const i of textCols) widths[i] += toText / textCols.length;
      const rest = (extra - toText) / widths.length;
      widths = widths.map((w) => w + rest);
    }
    const tableW = widths.reduce((a, b) => a + b, 0);
    // Column x positions; in RTL the first column starts at the right edge.
    const xs: number[] = [];
    let acc = 0;
    for (const w of widths) { xs.push(rep.rtl ? M + avail - acc - w : M + acc); acc += w; }
    const left = rep.rtl ? M + avail - tableW : M;

    const rowH = size * 2.05;
    const headLines = t.columns.map((c, i) => wrap(c.label, bold, size, widths[i] - 2 * pad));
    const headH = Math.max(1, ...headLines.map((l) => l.length)) * size * 1.25 + 2 * pad + 2;

    const drawHead = () => {
      page.drawRectangle({ x: left, y: y - headH, width: tableW, height: headH, color: HEAD });
      t.columns.forEach((_, i) => {
        const lines = headLines[i];
        const blockH = lines.length * size * 1.25;
        lines.forEach((ln, k) => text(page, ln, xs[i] + pad, y - (headH - blockH) / 2 - (k + 1) * size * 1.25 + size * 0.3, widths[i] - 2 * pad, { font: bold, size, align: 'center' }));
      });
      grid(y, y - headH);
      y -= headH;
    };
    const grid = (top: number, bottom: number) => {
      page.drawRectangle({ x: left, y: bottom, width: tableW, height: top - bottom, borderColor: LINE, borderWidth: 0.6 });
      for (let i = 1; i < widths.length; i++) {
        const x = rep.rtl ? xs[i - 1] : xs[i];
        page.drawLine({ start: { x, y: top }, end: { x, y: bottom }, thickness: 0.4, color: LINE });
      }
    };
    const drawRow = (r: Cell[], k: number, foot: boolean) => {
      if (y - rowH < M + 18) { newPage(); drawHead(); }
      if (foot) page.drawRectangle({ x: left, y: y - rowH, width: tableW, height: rowH, color: FOOT });
      else if (k % 2 === 1) page.drawRectangle({ x: left, y: y - rowH, width: tableW, height: rowH, color: ZEBRA });
      r.forEach((v, i) => {
        if (i >= widths.length) return;
        const num = t.columns[i].kind === 'num';
        text(page, cellText(v), xs[i] + pad, y - rowH / 2 - size * 0.35, widths[i] - 2 * pad, { font: foot ? bold : reg, size, align: num ? 'center' : 'start' });
      });
      grid(y, y - rowH);
      y -= rowH;
    };

    if (t.heading) {
      if (y - 20 - headH - rowH < M + 18) newPage();
      text(page, t.heading, M, y - 13, avail, { font: bold, size: 11.5 });
      y -= 20;
    } else if (y - headH - rowH < M + 18) newPage();
    drawHead();
    t.rows.forEach((r, k) => drawRow(r, k, false));
    (t.footer ?? []).forEach((r, k) => drawRow(r, k, true));
    y -= 14;
  }

  for (const sh of rep.sheets) {
    newPage();
    text(page, sh.title, M, y - 16, W - 2 * M, { font: bold, size: 16 });
    y -= 24;
    for (const m of sh.meta ?? []) { text(page, m, M, y - 10, W - 2 * M, { font: reg, size: 9.5, color: MUTED }); y -= 14; }
    y -= 6;
    for (const tb of sh.tables) table(tb);
  }

  // Footer with page numbers on every page.
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `${rep.footer ? rep.footer + '  ·  ' : ''}${i + 1} / ${pages.length}`;
    text(p, label, M, M - 16, W - 2 * M, { font: reg, size: 8, color: MUTED, align: 'center' });
  });
  return doc.save();
}

/** Browser: load the bundled fonts (precached by the service worker, so this works offline). */
export async function loadFonts(): Promise<PdfFonts> {
  const [r, b] = await Promise.all([
    import('./fonts/Cairo-Regular.ttf?url'),
    import('./fonts/Cairo-Bold.ttf?url')
  ]);
  const get = async (u: string) => new Uint8Array(await (await fetch(u)).arrayBuffer());
  return { regular: await get(r.default), bold: await get(b.default) };
}
