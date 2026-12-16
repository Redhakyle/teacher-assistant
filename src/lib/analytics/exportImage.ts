import { BANDS, bandRange, type BandId } from './bands';
import type { Distribution } from './analytics';
import { donutArcs, abovePercent } from './donut';

/**
 * "Save as image" for the donut grid (Analytics Phase 4): draws the class result on a <canvas> in the
 * browser and returns a PNG. No server, no library. Always light colours on white so the picture reads
 * the same when shared or printed. RTL: text right-aligned and the ring runs counter-clockwise, like the page.
 */
export interface ImageChart { title: string; sub?: string; dist: Distribution }
export interface ImageText {
  heading: string; subheading: string;
  band: (b: BandId) => string;
  graded: string; above: (p: number) => string; noMarks: string; notGraded: (n: number) => string;
  footer: string;
}

const W = 340, H = 400, PAD = 24, HEAD = 96, FOOT = 64;

export async function donutGridPng(charts: readonly ImageChart[], tx: ImageText, rtl: boolean): Promise<Blob> {
  // 1–3 charts in one row, 4 as 2 x 2, more in rows of 3 (reads well on a phone screen too).
  const n = charts.length || 1;
  const cols = n <= 3 ? n : n === 4 ? 2 : 3;
  const rows = Math.ceil(charts.length / cols) || 1;
  const width = PAD * 2 + cols * W, height = HEAD + rows * H + FOOT;
  const scale = 2;
  const cv = document.createElement('canvas');
  cv.width = width * scale; cv.height = height * scale;
  const ctx = cv.getContext('2d')!;
  ctx.scale(scale, scale);
  try { await document.fonts?.ready; } catch { /* fonts API missing: system font */ }
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const startX = (x0: number, w: number) => (rtl ? x0 + w : x0);
  ctx.textAlign = 'start';

  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#1a1d1b'; ctx.font = `800 26px ${font}`; ctx.textBaseline = 'alphabetic';
  ctx.fillText(tx.heading, startX(PAD, width - PAD * 2), 46, width - PAD * 2);
  ctx.fillStyle = '#5b625e'; ctx.font = `600 15px ${font}`;
  ctx.fillText(tx.subheading, startX(PAD, width - PAD * 2), 72, width - PAD * 2);

  charts.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const vc = rtl ? cols - 1 - col : col;
    const x = PAD + vc * W, y = HEAD + row * H;
    drawCard(ctx, c, x + 6, y + 6, W - 12, H - 12, tx, rtl, font);
  });

  // Footer: band key with ranges (symbol + label + range, never colour alone).
  let fx = rtl ? width - PAD : PAD;
  const fy = height - FOOT / 2 - 4;
  ctx.font = `600 13px ${font}`;
  for (const b of BANDS) {
    const text = `${tx.band(b.id)} ${bandRange(b)}`;
    const tw = ctx.measureText(text).width;
    const sx = rtl ? fx - 18 : fx;
    swatch(ctx, b.id, sx, fy - 13, 18, font);
    ctx.fillStyle = '#1a1d1b'; ctx.textAlign = 'start';
    ctx.fillText(text, rtl ? sx - 6 : sx + 24, fy);
    fx = rtl ? sx - 6 - tw - 20 : sx + 24 + tw + 20;
  }
  ctx.fillStyle = '#7a817d'; ctx.font = `500 12px ${font}`;
  ctx.fillText(tx.footer, startX(PAD, width - PAD * 2), height - 12, width - PAD * 2);

  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), 'image/png'));
}

const COLOR: Record<BandId, string> = Object.fromEntries(BANDS.map((b) => [b.id, b.color.light])) as Record<BandId, string>;
const DARK_TEXT: Record<BandId, boolean> = { low: false, weak: true, fair: true, strong: false };

function swatch(ctx: CanvasRenderingContext2D, b: BandId, x: number, y: number, s: number, font: string) {
  ctx.fillStyle = COLOR[b];
  ctx.beginPath(); ctx.roundRect?.(x, y, s, s, 5); if (!ctx.roundRect) ctx.rect(x, y, s, s); ctx.fill();
  ctx.fillStyle = DARK_TEXT[b] ? '#1b1b1b' : '#ffffff';
  ctx.font = `800 ${Math.round(s * 0.55)}px ${font}`; ctx.textAlign = 'center';
  ctx.fillText(BANDS.find((d) => d.id === b)!.symbol, x + s / 2, y + s * 0.72);
  ctx.textAlign = 'start';
}

function drawCard(ctx: CanvasRenderingContext2D, c: ImageChart, x: number, y: number, w: number, h: number, tx: ImageText, rtl: boolean, font: string) {
  ctx.fillStyle = '#f4f6f4';
  ctx.beginPath(); ctx.roundRect?.(x, y, w, h, 16); if (!ctx.roundRect) ctx.rect(x, y, w, h); ctx.fill();
  const tx0 = rtl ? x + w - 14 : x + 14;
  ctx.textAlign = 'start';
  ctx.fillStyle = '#1a1d1b'; ctx.font = `750 17px ${font}`;
  ctx.fillText(c.title, tx0, y + 28, w - 28);
  if (c.sub) { ctx.fillStyle = '#7a817d'; ctx.font = `500 12px ${font}`; ctx.fillText(c.sub, tx0, y + 46, w - 28); }

  // Ring
  const cx = x + w / 2, cy = y + 128, r = 62, sw = 22;
  ctx.lineWidth = sw;
  ctx.strokeStyle = '#e3e7e4'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  const arcs = donutArcs(c.dist);
  const gap = arcs.length > 1 ? 0.025 : 0;
  for (const a of arcs) {
    const s = -Math.PI / 2 + (a.start * Math.PI * 2 + gap / 2) * (rtl ? -1 : 1);
    const e = -Math.PI / 2 + ((a.start + a.len) * Math.PI * 2 - gap / 2) * (rtl ? -1 : 1);
    ctx.strokeStyle = COLOR[a.band]; ctx.beginPath(); ctx.arc(cx, cy, r, s, e, rtl); ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.fillStyle = '#1a1d1b';
  if (c.dist.graded) {
    ctx.font = `800 24px ${font}`; ctx.fillText(String(c.dist.graded), cx, cy - 2);
    ctx.font = `600 11px ${font}`; ctx.fillStyle = '#5b625e'; ctx.fillText(tx.graded, cx, cy + 14);
    ctx.font = `700 11px ${font}`; ctx.fillStyle = '#1a1d1b'; ctx.fillText(tx.above(abovePercent(c.dist) ?? 0), cx, cy + 29);
  } else {
    ctx.font = `800 24px ${font}`; ctx.fillStyle = '#9aa19d'; ctx.fillText('—', cx, cy + 8);
  }

  // Legend rows
  let ly = y + 222;
  if (!c.dist.graded) {
    ctx.font = `600 13px ${font}`; ctx.fillStyle = '#5b625e'; ctx.fillText(tx.noMarks, cx, ly + 10);
  } else {
    for (const bk of c.dist.bands) {
      const sx = rtl ? x + w - 14 - 20 : x + 14;
      swatch(ctx, bk.band, sx, ly, 20, font);
      ctx.fillStyle = bk.count ? '#1a1d1b' : '#9aa19d';
      ctx.font = `650 13px ${font}`; ctx.textAlign = 'start';
      ctx.fillText(tx.band(bk.band), rtl ? sx - 8 : sx + 28, ly + 15, w - 140);
      ctx.font = `800 14px ${font}`; ctx.textAlign = 'end';
      // Numbers stay left-to-right in both languages: "35%  7".
      ctx.direction = 'ltr';
      const num = `${bk.percent}%   (${bk.count})`;
      if (rtl) { ctx.textAlign = 'left'; ctx.fillText(num, x + 14, ly + 15); }
      else { ctx.textAlign = 'right'; ctx.fillText(num, x + w - 14, ly + 15); }
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = 'start';
      ly += 30;
    }
  }
  if (c.dist.notGraded.length) {
    ctx.font = `600 12px ${font}`; ctx.fillStyle = '#5b625e'; ctx.textAlign = 'start';
    ctx.fillText(tx.notGraded(c.dist.notGraded.length), tx0, y + h - 14, w - 28);
  }
  ctx.textAlign = 'start';
}

/** Share the PNG on a phone when the system share sheet takes files, otherwise download it. */
export async function savePng(blob: Blob, name: string): Promise<'shared' | 'saved'> {
  const file = new File([blob], name, { type: 'image/png' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if ((e as DOMException)?.name === 'AbortError') return 'shared'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'saved';
}
