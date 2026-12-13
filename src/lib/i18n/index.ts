import { derived } from 'svelte/store';
import { settings } from '../stores/settings';
import { en, type Key } from './en';
import { ar } from './ar';

const dicts = { en, ar } as const;

/** Pure translate function (used by tests and non-component code). */
export function translate(lang: 'en' | 'ar', key: Key, vars?: Record<string, string | number>): string {
  let s: string = dicts[lang][key] ?? en[key] ?? key;
  // Text values (names) are wrapped in Unicode isolates (FSI ... PDI) so an Arabic name inside an
  // English sentence (or the reverse) keeps its own direction and does not scramble punctuation.
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, typeof v === 'number' ? String(v) : `\u2068${v}\u2069`);
  return s;
}

/** `$t('key', {vars})` in components. */
export const t = derived(settings, ($s) => (key: Key, vars?: Record<string, string | number>) => translate($s.language, key, vars));

/** Locale-aware date formatting. Always Western digits (latn), per spec. */
export const fmt = derived(settings, ($s) => {
  const loc = $s.language === 'ar' ? 'ar-DZ-u-nu-latn' : 'en-GB';
  return {
    date: (d: Date | string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) =>
      new Intl.DateTimeFormat(loc, o).format(typeof d === 'string' ? new Date(d) : d),
    number: (n: number, digits = 0) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(n),
    /** Weekday name for 0 = Sunday ... 6 = Saturday. */
    weekday: (d: number, style: 'long' | 'short' = 'long') =>
      new Intl.DateTimeFormat(loc, { weekday: style }).format(new Date(2026, 11, 13 + d, 12)),
    // First-strong isolate keeps "1,500 DA" in that order inside Arabic sentences.
    money: (n: number) => `\u2068${new Intl.NumberFormat('en-US').format(Math.round(n))} ${$s.currency}\u2069`
  };
});

export type { Key };
