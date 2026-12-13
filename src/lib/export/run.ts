import { download, type Report } from './report';

export type ExportFormat = 'xlsx' | 'pdf';

/**
 * Build and download a report. The writers (and the PDF font) are loaded only when an export is
 * made, so they stay out of the initial bundle; the service worker precaches them for offline use.
 */
export async function runExport(rep: Report, format: ExportFormat): Promise<string> {
  if (format === 'xlsx') {
    const { buildXlsx, XLSX_MIME } = await import('./xlsx');
    const name = `${rep.fileBase}.xlsx`;
    download(buildXlsx(rep), name, XLSX_MIME);
    return name;
  }
  const { buildPdf, loadFonts } = await import('./pdf');
  const name = `${rep.fileBase}.pdf`;
  download(await buildPdf(rep, await loadFonts()), name, 'application/pdf');
  return name;
}
