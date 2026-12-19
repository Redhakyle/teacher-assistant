import { describe, it, expect } from 'vitest';
import { balanceOf, costOf, hoursFor, hoursTaught, hashPin, checkPin, fmtDuration } from '../src/lib/domain/private';

const S = (status: 'taught' | 'cancelled', durationMinutes: number, deleted?: 0 | 1) => ({ status, durationMinutes, deleted });
const P = (amount: number, deleted?: 0 | 1) => ({ amount, deleted });

describe('private balance', () => {
  const plain = { hourlyRate: 1500 };
  it('cancelled sessions are never charged and never count as hours', () => {
    const b = balanceOf(plain, [S('taught', 60), S('cancelled', 120), S('taught', 90)], []);
    expect(b.hoursTaught).toBe(2.5);
    expect(b.owed).toBe(3750);
    expect(b.sessionsCancelled).toBe(1);
    expect(balanceOf(plain, [S('cancelled', 120), S('cancelled', 60)], []).owed).toBe(0);
  });
  it('deleted sessions and payments are ignored', () => {
    const b = balanceOf(plain, [S('taught', 60), S('taught', 60, 1)], [P(500), P(9999, 1)]);
    expect([b.owed, b.paid, b.balance]).toEqual([1500, 500, 1000]);
  });
  it('balance sign: positive owes, negative is credit, ~0 is settled', () => {
    expect(balanceOf(plain, [S('taught', 120)], [P(1000)])).toMatchObject({ balance: 2000, status: 'owing' });
    expect(balanceOf(plain, [S('taught', 60)], [P(2000)])).toMatchObject({ balance: -500, status: 'credit' });
    expect(balanceOf(plain, [S('taught', 60)], [P(1500)])).toMatchObject({ balance: 0, status: 'settled', paidRatio: 1 });
  });
  it('hours paid for = amount / rate', () => {
    expect(balanceOf(plain, [], [P(2250)])).toMatchObject({ hoursPaid: 1.5, hoursPaidIsEstimate: false });
  });
  it('package: first hours at package price, extra hours at hourly rate', () => {
    const pk = { hourlyRate: 2000, package: { hours: 20, price: 30000 } }; // 1500 DA/h inside the package
    expect(costOf(pk, 10)).toBe(15000);
    expect(costOf(pk, 20)).toBe(30000);
    expect(costOf(pk, 22.5)).toBe(35000);
    expect(hoursFor(pk, 15000)).toBe(10);
    expect(hoursFor(pk, 35000)).toBe(22.5);
    const b = balanceOf(pk, [...Array(15).fill(S('taught', 90)), S('cancelled', 90)], [P(30000)]); // 22.5 h taught
    expect(b).toMatchObject({ hoursTaught: 22.5, owed: 35000, paid: 30000, balance: 5000, hoursPaid: 20, hoursPaidIsEstimate: true, status: 'owing' });
  });
  it('package at the same rate as hourly is not an estimate', () => {
    expect(balanceOf({ hourlyRate: 1500, package: { hours: 10, price: 15000 } }, [], [P(3000)]).hoursPaidIsEstimate).toBe(false);
  });
  it('helpers', () => {
    expect(hoursTaught([S('taught', 45), S('taught', 30)])).toBe(1.25);
    expect([fmtDuration(60), fmtDuration(90), fmtDuration(135)]).toEqual(['1h', '1h30', '2h15']);
  });
});

describe('PIN', () => {
  it('is stored salted and hashed, and checks correctly', async () => {
    const h = await hashPin('2580');
    expect(h).not.toContain('2580');
    expect(h).not.toBe(await hashPin('2580')); // random salt
    expect(await checkPin('2580', h)).toBe(true);
    expect(await checkPin('2581', h)).toBe(false);
  });
});

// Guard: High School code must never read Private data. Only the Private screens and shared plumbing may touch it.
describe('separation', () => {
  const files = import.meta.glob('../src/**/*.{ts,svelte}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  // Private screens, their forms, and the shared plumbing (database schema, sheet router, quick actions, settings PIN,
  // whole-app backup with its PIN gate (Backup screen and the delete dialog's "Download backup first"), demo data) may
  // mention private data, and so may the Update 6 timetable migration and forms (a session's class can be a VIP student;
  // class colors are compared with VIP colors), and the Update 6 Timetable screen (groups and VIP together).
  // Those forms and the Timetable hide VIP names while the Private PIN lock is on.
  // The High School export may not.
  const allowed = (p: string) => /\/(Private|Pin)[^/]*\.svelte$|\/private\.ts$|\/db\/(db|types|repo)\.ts$|\/sheets\.ts$|\/(Sheets|QuickActions|App|Settings|Backup|DeleteDialog)\.svelte$|\/domain\/demo\.ts$|\/domain\/timetableMigrate\.ts$|\/(ClassSheet|SessionSheet|ColorField|Timetable)\.svelte$/.test(p);
  it('no High School file reads private tables or the private store', () => {
    expect(Object.keys(files).length).toBeGreaterThan(40);
    const bad = Object.entries(files).filter(([p]) => !allowed(p)).filter(([, src]) => /privateStudents|privateSessions|privatePayments|stores\/private|domain\/private/.test(src)).map(([p]) => p);
    expect(bad).toEqual([]);
  });
});
