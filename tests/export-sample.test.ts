// Writes real exports of the demo data to $EXPORT_OUT for manual inspection (skipped otherwise):
//   EXPORT_OUT=/some/folder npx vitest run tests/export-sample.test.ts
import 'fake-indexeddb/auto';
import { it } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { loadDemo } from '../src/lib/domain/demo';
import { classReport, loadClassData } from '../src/lib/export/highSchool';
import { privateReport, loadPrivData } from '../src/lib/export/private';
import { buildPdf } from '../src/lib/export/pdf';
import { buildXlsx } from '../src/lib/export/xlsx';
import { dmy } from '../src/lib/export/report';
import { translate } from '../src/lib/i18n';
import { DEFAULT_SETTINGS } from '../src/lib/domain/settings';
import reg from '../src/lib/export/fonts/Cairo-Regular.ttf?inline';
import bold from '../src/lib/export/fonts/Cairo-Bold.ttf?inline';

const bytes = (d: string) => Uint8Array.from(atob(d.split(',')[1]), (c) => c.charCodeAt(0));
const out = (globalThis as any).process?.env?.EXPORT_OUT as string | undefined;

it.skipIf(!out)('writes demo exports in Arabic and English', async () => {
  const fs = await import(/* @vite-ignore */ 'node:fs' as string);
  _setDb(new TeacherDB('sample-' + Math.random()));
  const today = new Date(2026, 11, 13);
  await loadDemo((k, v) => translate('ar', k, v), today);
  const sem = (await db.semesters.toArray()).find((s) => s.isCurrent)!;
  const fonts = { regular: bytes(reg), bold: bytes(bold) };
  for (const lang of ['ar', 'en'] as const) {
    const tr = (k: any, v?: any) => translate(lang, k, v);
    const data = await loadClassData('demo_class', sem.id);
    const rep = classReport(data!, { tr, rtl: lang === 'ar', settings: { ...DEFAULT_SETTINGS, teacherName: lang === 'ar' ? 'أ. هاشمي' : 'Mr Hachemi' }, fmtDate: dmy, today: '2026-12-13' });
    fs.writeFileSync(`${out}/class-${lang}.pdf`, await buildPdf(rep, fonts));
    fs.writeFileSync(`${out}/class-${lang}.xlsx`, buildXlsx(rep));
    const prep = privateReport(await loadPrivData(), { tr, rtl: lang === 'ar', currency: 'DA', fmtDate: dmy, today: '2026-12-13' });
    fs.writeFileSync(`${out}/private-${lang}.pdf`, await buildPdf(prep, fonts));
    fs.writeFileSync(`${out}/private-${lang}.xlsx`, buildXlsx(prep));
  }
});
