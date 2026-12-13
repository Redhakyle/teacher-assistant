/** Normalise a name for search and duplicate checks (case, spacing, Arabic letter variants, diacritics). */
export function normName(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[ً-ْٰـ]/g, '') // harakat, dagger alif, tatweel
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Leading numbering or bullets: "1.", "01-", "(3)", "١٢)", "- ", "• ", "3\t".
const LEAD = /^\s*(?:[([]?[0-9٠-٩۰-۹]+[)\].:\-،,]?\s*[-–—.)]?\s*|[-–—•*·▪●◦]+\s*)/;
export const MAX_NAME = 80;

export interface ParsedNames { names: string[]; duplicates: string[] }

/**
 * Parse a pasted list of names (one per line). Ignores numbering, bullets, blank lines,
 * lines without letters, and duplicates (inside the paste and against `existing`).
 * Tabs (pasted spreadsheet columns) become spaces.
 */
export function parseNames(text: string, existing: string[] = []): ParsedNames {
  const seen = new Set(existing.map(normName));
  const names: string[] = [];
  const duplicates: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.replace(/\t+/g, ' ').replace(LEAD, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    if (!s || !/\p{L}/u.test(s)) continue;
    const k = normName(s);
    if (seen.has(k)) { duplicates.push(s); continue; }
    seen.add(k);
    names.push(s);
  }
  return { names, duplicates };
}

/** Initials for avatars: first letter of the first two words. */
export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase();
}
