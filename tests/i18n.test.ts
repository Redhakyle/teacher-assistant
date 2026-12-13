import { describe, it, expect } from 'vitest';
import { en } from '../src/lib/i18n/en';
import { ar } from '../src/lib/i18n/ar';

describe('i18n', () => {
  it('Arabic has exactly the English keys, none empty', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(ar)) expect(v.trim(), k).not.toBe('');
  });
  it('placeholders match in both languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(ph(ar[k]), k).toBe(ph(en[k]));
  });
  it('uses the agreed Algerian terms', () => {
    expect(ar['cat.attendance']).toBe('الحضور');
    expect(ar['cat.participation']).toBe('المشاركة');
    expect(ar['cat.behavior']).toBe('السلوك');
    expect(ar['cat.copybook']).toBe('الكراس');
    expect(ar['cat.assignments']).toBe('الواجبات');
  });
});
