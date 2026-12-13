import { db } from '../db/db';
import type { PrivateStudent, PrivateSession, PrivatePayment } from '../db/types';
import { balanceOf, fmtDuration } from '../domain/private';
import type { Key } from '../i18n';
import { r2, slug, type Cell, type Report, type Sheet } from './report';

/**
 * Private / VIP export: per student, the sessions (date, duration, status), hours taught, payments,
 * amount due, amount paid and balance. Reads Private tables only, so it can never contain High School data.
 */
type Tr = (key: Key, vars?: Record<string, string | number>) => string;

export interface PrivData {
  students: PrivateStudent[];
  sessions: PrivateSession[];
  payments: PrivatePayment[];
}
export interface PrivOpts { tr: Tr; rtl: boolean; currency: string; fmtDate: (iso: string) => string; today: string; teacherName?: string }

const money = (n: number) => r2(n);

export function privateReport(d: PrivData, o: PrivOpts): Report {
  const { tr } = o;
  const cur = o.currency;
  const statusLabel = (b: ReturnType<typeof balanceOf>) => tr(b.status === 'owing' ? 'vip.owes' : b.status === 'credit' ? 'vip.credit' : 'vip.settled');
  const sheets: Sheet[] = [];
  const all = d.students.map((st) => {
    const se = d.sessions.filter((x) => x.studentId === st.id).sort((a, b) => a.date.localeCompare(b.date));
    const pa = d.payments.filter((x) => x.studentId === st.id).sort((a, b) => a.date.localeCompare(b.date));
    return { st, se, pa, b: balanceOf(st, se, pa) };
  });

  if (all.length > 1) {
    const rows: Cell[][] = all.map(({ st, b }) => [st.name, b.sessionsTaught, b.sessionsCancelled, r2(b.hoursTaught), money(b.owed), money(b.paid), money(b.balance), statusLabel(b)]);
    const sum = (k: 'owed' | 'paid' | 'balance') => money(all.reduce((a, x) => a + x.b[k], 0));
    sheets.push({
      name: tr('exp.privSummary'),
      title: `${tr('exp.privTitle')} · ${tr('exp.privSummary')}`,
      meta: [tr('exp.meta.count', { n: all.length }), tr('exp.balanceNote'), tr('exp.meta.created', { d: o.fmtDate(o.today) })],
      tables: [{
        columns: [
          { label: tr('vip.student'), kind: 'text' },
          { label: tr('exp.col.taught'), kind: 'num' },
          { label: tr('exp.col.cancelled'), kind: 'num' },
          { label: tr('vip.hoursTaught'), kind: 'num' },
          { label: tr('exp.col.owed', { cur }), kind: 'num' },
          { label: tr('exp.col.paid', { cur }), kind: 'num' },
          { label: tr('exp.col.balance', { cur }), kind: 'num' },
          { label: tr('vip.status'), kind: 'text' }
        ],
        rows,
        footer: [[tr('exp.total'), null, null, r2(all.reduce((a, x) => a + x.b.hoursTaught, 0)), sum('owed'), sum('paid'), sum('balance'), null]]
      }]
    });
  }

  for (const { st, se, pa, b } of all) {
    const pricing = st.package && st.package.hours > 0
      ? tr('exp.pricePkg', { h: st.package.hours, p: `${st.package.price} ${cur}`, r: `${st.hourlyRate} ${cur}` })
      : tr('exp.priceRate', { r: `${st.hourlyRate} ${cur}` });
    sheets.push({
      name: st.name,
      title: `${tr('exp.privTitle')} · \u2068${st.name}\u2069`,
      meta: [pricing, tr('exp.balanceNote'), tr('exp.meta.created', { d: o.fmtDate(o.today) })],
      tables: [
        {
          heading: tr('exp.privSummary'),
          columns: [
            { label: tr('vip.hoursTaught'), kind: 'num' },
            { label: tr('exp.col.owed', { cur }), kind: 'num' },
            { label: tr('exp.col.paid', { cur }), kind: 'num' },
            { label: tr('exp.col.balance', { cur }), kind: 'num' },
            { label: tr('vip.status'), kind: 'text' }
          ],
          rows: [[r2(b.hoursTaught), money(b.owed), money(b.paid), money(b.balance), statusLabel(b)]]
        },
        {
          heading: tr('vip.sessionsN', { n: se.length }),
          columns: [
            { label: tr('exp.col.date'), kind: 'text' },
            { label: tr('vip.duration'), kind: 'text' },
            { label: tr('exp.col.hours'), kind: 'num' },
            { label: tr('vip.status'), kind: 'text' },
            { label: tr('exp.col.notes'), kind: 'text' }
          ],
          rows: se.map((x) => [
            o.fmtDate(x.date), fmtDuration(x.durationMinutes), x.status === 'taught' ? r2(x.durationMinutes / 60) : 0,
            tr(x.status === 'taught' ? 'vip.taught' : 'vip.cancelled'),
            [x.reason ?? '', x.rescheduledTo ? tr('vip.movedTo', { d: o.fmtDate(x.rescheduledTo) }) : ''].filter(Boolean).join(' · ')
          ]),
          footer: se.length ? [[tr('exp.total'), null, r2(b.hoursTaught), null, null]] : []
        },
        {
          heading: tr('vip.paymentsN', { n: pa.length }),
          columns: [
            { label: tr('exp.col.date'), kind: 'text' },
            { label: tr('exp.col.amount', { cur }), kind: 'num' },
            { label: tr('exp.col.notes'), kind: 'text' }
          ],
          rows: pa.map((x) => [o.fmtDate(x.date), money(x.amount), x.note ?? '']),
          footer: pa.length ? [[tr('exp.total'), money(b.paid), null]] : []
        }
      ]
    });
  }
  const one = all.length === 1 ? slug(all[0].st.name) : 'all';
  return {
    fileBase: `private_${one}_${o.today}`,
    rtl: o.rtl,
    landscape: false,
    footer: `${tr('app.name')} · ${o.fmtDate(o.today)}`,
    sheets
  };
}

/** Read private students (all active ones, or one) with their live sessions and payments. */
export async function loadPrivData(studentId?: string): Promise<PrivData> {
  const alive = <T extends { deleted?: 0 | 1 }>(l: T[]) => l.filter((x) => !x.deleted);
  const coll = new Intl.Collator(['ar', 'en'], { sensitivity: 'base', numeric: true });
  const students = alive(await db.privateStudents.toArray())
    .filter((s) => (studentId ? s.id === studentId : s.active))
    .sort((a, b) => coll.compare(a.name, b.name));
  const ids = new Set(students.map((s) => s.id));
  return {
    students,
    sessions: alive(await db.privateSessions.toArray()).filter((x) => ids.has(x.studentId)),
    payments: alive(await db.privatePayments.toArray()).filter((x) => ids.has(x.studentId))
  };
}
