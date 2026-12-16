/**
 * Mark bands for the analytics dashboard. THE single place to edit band limits, colours and symbols.
 *
 * Every mark is first normalised to /20 (analytics.ts `toTwenty`). A band holds marks from `min`
 * (included) up to `max` (excluded), except the last band, which also includes `max` (20).
 *
 * Colours: checked with the dataviz palette validator (lightness, chroma, colour-blind separation for
 * deutan/protan/tritan, contrast) on the app's light surface #FFFFFF and dark surface #1A1D1B.
 * Light mode: orange and light green sit under 3:1 contrast with white, so a band is never shown by
 * colour alone: every chart and legend also shows the band's symbol, its label and its number range,
 * and `pattern` gives Phase 2 a texture for print / forced-colours.
 */
export type BandId = 'low' | 'weak' | 'fair' | 'strong';

export interface BandDef {
  id: BandId;
  /** Lowest mark in the band (included), out of 20. */
  min: number;
  /** Upper limit (excluded), out of 20; the last band includes it. */
  max: number;
  color: { light: string; dark: string };
  /** Second signal next to the colour (never colour alone). */
  symbol: string;
  /** Texture for charts when colour cannot be relied on (Phase 2). */
  pattern: 'cross' | 'diagonal' | 'dots' | 'solid';
}

/** All marks are compared on this scale. */
export const SCALE = 20;
/** "Above average" = this mark or more (exactly 10 counts as above average). Also the pass mark. */
export const PASS_MARK = 10;

export const BANDS: readonly BandDef[] = [
  { id: 'low',    min: 0,  max: 5,  color: { light: '#C93636', dark: '#D9485F' }, symbol: '✕', pattern: 'cross' },
  { id: 'weak',   min: 5,  max: 10, color: { light: '#E8902A', dark: '#CF9022' }, symbol: '!', pattern: 'diagonal' },
  { id: 'fair',   min: 10, max: 15, color: { light: '#5DBE9A', dark: '#40B2A0' }, symbol: '✓', pattern: 'dots' },
  { id: 'strong', min: 15, max: 20, color: { light: '#1F6B40', dark: '#3A8434' }, symbol: '★', pattern: 'solid' }
];

export const BAND_IDS: readonly BandId[] = BANDS.map((b) => b.id);

/** Band of a mark already on /20. Values outside 0..20 are clamped (callers drop invalid marks first). */
export function bandOf(mark20: number): BandId {
  const m = Math.min(SCALE, Math.max(0, mark20));
  for (const b of BANDS) if (m >= b.min && m < b.max) return b.id;
  return BANDS[BANDS.length - 1].id; // exactly 20
}

export const isAboveAverage = (mark20: number) => mark20 >= PASS_MARK;

/** Text range shown under each band label, e.g. "0 – 4.99", "15 – 20". */
export function bandRange(b: BandDef): string {
  const last = b === BANDS[BANDS.length - 1];
  return `${b.min} – ${last ? b.max : (b.max - 0.01).toFixed(2)}`;
}

/**
 * CSS custom properties `--band-<id>` for light and dark themes, generated from the table above so the
 * colours live in one place. Injected once by the analytics page.
 */
export function bandCss(): string {
  const vars = (k: 'light' | 'dark') => BANDS.map((b) => `--band-${b.id}:${b.color[k]};`).join('');
  return `:root{${vars('light')}}:root[data-theme='dark']{${vars('dark')}}`;
}
