import { describe, it, expect } from 'vitest';
import { parseNames, normName, initials } from '../src/lib/domain/names';

describe('parseNames', () => {
  it('strips numbering, bullets, blanks and tabs', () => {
    const r = parseNames('1. Sara Benali\n2) Yacine Haddad\n\n  03 - Amina Kaci \n(4) Omar\n- Lina\n• Nour\n5\tMehdi\tZerrouki\n   \n42');
    expect(r.names).toEqual(['Sara Benali', 'Yacine Haddad', 'Amina Kaci', 'Omar', 'Lina', 'Nour', 'Mehdi Zerrouki']);
  });
  it('handles Arabic names and Arabic-Indic numbering', () => {
    const r = parseNames('١. محمد الأمين\n٢) فاطمة الزهراء\n3- Ahmed بن علي');
    expect(r.names).toEqual(['محمد الأمين', 'فاطمة الزهراء', 'Ahmed بن علي']);
  });
  it('drops duplicates inside the paste and against existing students', () => {
    const r = parseNames('Sara Benali\nsara  benali\nأحمد\nاحمد\nKarim', ['Karim']);
    expect(r.names).toEqual(['Sara Benali', 'أحمد']);
    expect(r.duplicates).toEqual(['sara benali', 'احمد', 'Karim']);
  });
  it('imports 45 mixed names in one go', () => {
    const list = Array.from({ length: 45 }, (_, i) => `${i + 1}. ${i % 2 ? 'تلميذ' : 'Student'} ${String.fromCharCode(65 + (i % 26))}${i}`).join('\r\n');
    expect(parseNames(list).names).toHaveLength(45);
  });
  it('normalises and builds initials', () => {
    expect(normName('  Ğül  ÄB ')).toBe('ğül äb');
    expect(normName('فاطِمَة')).toBe(normName('فاطمه'));
    expect(initials('sara benali')).toBe('SB');
    expect(initials('محمد')).toBe('م');
  });
});
