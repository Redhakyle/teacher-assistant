import { describe, it, expect } from 'vitest';
import {
  parsePaste, parseGradeToken, splitLine, normalizeName, nameScore, matchName, matchRows, review, westernDigits,
  type ReviewRow
} from '../src/lib/domain/resultsImport';

const one = (line: string) => parsePaste(line).rows[0];

describe('grade tokens', () => {
  it('decimal comma and dot', () => {
    expect(parseGradeToken('12,5')).toEqual({ kind: 'num', value: 12.5 });
    expect(parseGradeToken('12.5')).toEqual({ kind: 'num', value: 12.5 });
    expect(parseGradeToken(' 7 ')).toEqual({ kind: 'num', value: 7 });
  });
  it('absent tokens', () => {
    for (const t of ['abs', 'ABS', 'غ', '-', '', 'Absent', 'غائب']) expect(parseGradeToken(t).kind, t).toBe('absent');
  });
  it('non-numeric', () => expect(parseGradeToken('twelve').kind).toBe('bad'));
  it('Arabic-Indic digits and decimal mark', () => {
    expect(westernDigits('١٢٫٥')).toBe('12.5');
    expect(parseGradeToken('١٤,٥')).toEqual({ kind: 'num', value: 14.5 });
    expect(parseGradeToken('۱۷')).toEqual({ kind: 'num', value: 17 });
  });
});

describe('line splitting', () => {
  it('tab, semicolon, comma, space', () => {
    expect(splitLine('Ali Ben\t12,5')).toEqual({ name: 'Ali Ben', grade: '12,5' });
    expect(splitLine('Ali Ben;12')).toEqual({ name: 'Ali Ben', grade: '12' });
    expect(splitLine('Ali Ben,12,5')).toEqual({ name: 'Ali Ben', grade: '12,5' });
    expect(splitLine('Ali Ben 12')).toEqual({ name: 'Ali Ben', grade: '12' });
  });
  it('trailing comma in the name ("Ben Ali, 12,5")', () => {
    expect(splitLine('Ben Ali, 12,5')).toEqual({ name: 'Ben Ali', grade: '12,5' });
  });
  it('Excel row with numbering and empty trailing columns', () => {
    expect(splitLine('3\tSara Kaci\t15\t\t')).toEqual({ name: 'Sara Kaci', grade: '15' });
  });
  it('trailing absent token', () => {
    expect(splitLine('Sara Kaci abs')).toEqual({ name: 'Sara Kaci', grade: 'abs' });
    expect(splitLine('سارة قاسي غ')).toEqual({ name: 'سارة قاسي', grade: 'غ' });
  });
});

describe('parsePaste', () => {
  it('skips empty lines, header, BOM and non-breaking spaces', () => {
    const p = parsePaste('﻿Name\tMark\n\nAli Ben\t12,5\r\n  \nSara\t14\n');
    expect(p.header).toBe('Name\tMark');
    expect(p.rows.map((r) => [r.name, r.value])).toEqual([['Ali Ben', 12.5], ['Sara', 14]]);
    expect(p.rows[0].line).toBe(3);
  });
  it('absent rows are not errors', () => {
    const p = parsePaste('Ali\tabs\nSara\t\nNour\t-\nYasmine 9');
    expect(p.rows.map((r) => [r.absent, r.value, r.bad])).toEqual([[true, null, false], [true, null, false], [true, null, false], [false, 9, false]]);
  });
  it('a name with no grade on a later line counts as no result (absent)', () => {
    const p = parsePaste('Ali 12\nSara');
    expect(p.rows[1]).toMatchObject({ name: 'Sara', absent: true, value: null });
  });
  it('non-numeric grade is flagged', () => {
    expect(one('Ali 12\nSara\ttwelve') && parsePaste('Ali 12\nSara\ttwelve').rows[1]).toMatchObject({ bad: true, value: null });
  });
  it('negative and above-max values are kept for review', () => {
    expect(one('Ali -3')).toMatchObject({ name: 'Ali', value: -3 });
    expect(one('Ali 25')).toMatchObject({ value: 25 });
  });
  it('numbers-only column', () => {
    const p = parsePaste('12\n13,5\nabs\n١٠');
    expect(p.numbersOnly).toBe(true);
    expect(p.rows.map((r) => r.value)).toEqual([12, 13.5, null, 10]);
  });
  it('numbers-only column with a header', () => {
    const p = parsePaste('Note\n12\n8');
    expect(p.header).toBe('Note');
    expect(p.numbersOnly).toBe(true);
    expect(p.rows).toHaveLength(2);
  });
  it('Arabic names with Arabic-Indic digits', () => {
    expect(one('محمد أمين بن علي\t١٥٫٢٥')).toMatchObject({ name: 'محمد أمين بن علي', value: 15.25 });
  });
});

const CLASS = [
  { id: 'a', name: 'Mohamed Amine Benali' },
  { id: 'b', name: 'Sara Kaci' },
  { id: 'c', name: 'Yacine Benali' },
  { id: 'd', name: 'Élodie Durand' },
  { id: 'e', name: 'محمد أمين بن علي' },
  { id: 'f', name: 'فاطمة الزهراء' },
  { id: 'g', name: 'Nour Hadj' },
  { id: 'h', name: 'Nour Hadj' }
];

describe('name matching', () => {
  it('normalizes case, accents, punctuation and Arabic letters', () => {
    expect(normalizeName('  ÉLODIE   Durand-')).toBe('elodie durand');
    expect(normalizeName('فاطِمة الزّهراء')).toBe(normalizeName('فاطمه الزهراء'));
    expect(normalizeName('أمين')).toBe(normalizeName('امين'));
    expect(normalizeName('مصطفى')).toBe(normalizeName('مصطفي'));
  });
  it('swapped first/last name and capitalization', () => {
    expect(nameScore('KACI sara', 'Sara Kaci')).toBe(1);
    expect(matchName('kaci SARA', CLASS)).toMatchObject({ studentId: 'b', status: 'matched' });
  });
  it('accents and small typos', () => {
    expect(matchName('Elodie Durand', CLASS)).toMatchObject({ studentId: 'd', status: 'matched' });
    expect(matchName('Sarah Kaci', CLASS)).toMatchObject({ studentId: 'b', status: 'matched' });
  });
  it('Arabic names (hamza / ta marbuta / harakat)', () => {
    expect(matchName('بن علي محمد امين', CLASS)).toMatchObject({ studentId: 'e', status: 'matched' });
    expect(matchName('فاطمه الزهراء', CLASS)).toMatchObject({ studentId: 'f', status: 'matched' });
  });
  it('glued words ("Benali" vs "Ben Ali")', () => {
    expect(nameScore('Mohamed Amine Ben Ali', 'Mohamed Amine Benali')).toBeGreaterThan(0.9);
  });
  it('two students with the same name are ambiguous, not guessed', () => {
    const m = matchName('Nour Hadj', CLASS);
    expect(m.status).toBe('ambiguous');
    expect(m.studentId).toBeNull();
    expect(m.candidates.map((c) => c.id).sort()).toEqual(['g', 'h']);
  });
  it('only a shared family name is not auto-accepted', () => {
    expect(matchName('Benali', CLASS).status).not.toBe('matched');
  });
  it('unknown name is unmatched', () => {
    expect(matchName('Zinedine Zidane', CLASS).status).toBe('unmatched');
  });
  it('numbers-only maps to class order; extra rows unmatched', () => {
    const m = matchRows(parsePaste('1\n2\n3'), CLASS.slice(0, 2));
    expect(m.map((x) => [x.studentId, x.status])).toEqual([['a', 'matched'], ['b', 'matched'], [null, 'unmatched']]);
  });
});

describe('review', () => {
  const row = (p: Partial<ReviewRow>): ReviewRow => ({ studentId: 'a', match: 'matched', ignored: false, value: 10, absent: false, bad: false, ...p });
  it('flags duplicates on both rows, above max, negative, invalid; counts and missing', () => {
    const r = review([
      row({ studentId: 'a' }), row({ studentId: 'a' }), row({ studentId: 'b', value: 25 }), row({ studentId: 'c', value: -1 }),
      row({ studentId: 'd', bad: true, value: null }), row({ studentId: null, match: 'ambiguous' }), row({ studentId: null, match: 'unmatched', ignored: true }),
      row({ studentId: 'e', value: null, absent: true })
    ], 20, ['a', 'b', 'c', 'd', 'e', 'f']);
    expect(r.statuses).toEqual(['duplicate', 'duplicate', 'aboveMax', 'negative', 'invalid', 'ambiguous', 'ignored', 'absent']);
    expect(r.counts).toEqual({ matched: 1, toFix: 6, ignored: 1 });
    expect(r.missing).toEqual(['f']);
  });
  it('grade above 20 is fine when the max is 40', () => {
    expect(review([row({ value: 35 })], 40, ['a']).statuses).toEqual(['ok']);
  });
  it('ignoring one duplicate clears the other', () => {
    expect(review([row({}), row({ ignored: true })], 20, ['a']).statuses).toEqual(['ok', 'ignored']);
  });
  it('numbers-only size mismatch', () => {
    expect(review([row({})], 20, ['a', 'b'], true).sizeMismatch).toBe(true);
  });
});
