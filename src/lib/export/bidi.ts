import bidiFactory from 'bidi-js';

/**
 * Bidirectional text for the PDF writer. PDF has no text engine, so each line is split into runs
 * in *visual* order with the Unicode Bidi Algorithm (bidi-js). Arabic letter shaping (initial,
 * medial, final forms and ligatures) is done by the font engine (fontkit, through pdf-lib), which
 * also draws an Arabic run right to left. Runs without Arabic letters at an RTL level (brackets,
 * punctuation) are reversed here, with mirrored brackets.
 */
const bidi = bidiFactory();

const CONTROLS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const RTL_STRONG = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_STRONG = /[A-Za-z\u00C0-\u02AF\u0370-\u03FF\u0400-\u04FF]/;

/** Direction of the first strong letter (like dir="auto"), or the fallback. */
export function autoDir(text: string, fallback: 'rtl' | 'ltr'): 'rtl' | 'ltr' {
  for (const ch of text) {
    if (RTL_STRONG.test(ch)) return 'rtl';
    if (LTR_STRONG.test(ch)) return 'ltr';
  }
  return fallback;
}

export interface Run { text: string; rtl: boolean; shaped: boolean }

/** Split one line into runs in left-to-right drawing order. */
export function visualRuns(text: string, dir: 'rtl' | 'ltr'): Run[] {
  // Isolates (FSI ... PDI, added around names and numbers by the translation layer) and marks take part in
  // the analysis, so "2026-2027" after Arabic text stays in order; they are removed before drawing (no glyphs).
  if (!text.replace(CONTROLS, '')) return [];
  const { levels } = bidi.getEmbeddingLevels(text, dir);
  const runs: { start: number; end: number; level: number }[] = [];
  let s = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || levels[i] !== levels[s]) { runs.push({ start: s, end: i, level: levels[s] }); s = i; }
  }
  // Rule L2: from the highest level down to the lowest odd level, reverse every sequence at that level or higher.
  const max = Math.max(...runs.map((r) => r.level));
  const minOdd = Math.min(...runs.map((r) => (r.level % 2 ? r.level : r.level + 1)));
  for (let lvl = max; lvl >= minOdd; lvl--) {
    for (let i = 0; i < runs.length; ) {
      if (runs[i].level >= lvl) {
        let j = i;
        while (j < runs.length && runs[j].level >= lvl) j++;
        const seg = runs.slice(i, j).reverse();
        runs.splice(i, j - i, ...seg);
        i = j;
      } else i++;
    }
  }
  return runs.map((r) => ({ ...r, str: text.slice(r.start, r.end).replace(CONTROLS, '') })).filter((r) => r.str).map((r) => {
    let str = r.str;
    const rtl = r.level % 2 === 1;
    if (!rtl) return { text: str, rtl, shaped: false };
    str = [...str].map((ch) => bidi.getMirroredCharacter(ch) ?? ch).join('');
    // fontkit reverses runs it detects as Arabic script; anything else at an RTL level is reversed here.
    if (ARABIC.test(str)) return { text: str, rtl, shaped: true };
    return { text: [...str].reverse().join(''), rtl, shaped: false };
  });
}
