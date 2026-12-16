import { createBackup, backupFileName } from './backup';
import { download } from '../export/report';
import { updateSettings } from '../stores/settings';

/** Download a full JSON backup now (Backup screen, and "Download backup first" before a delete). Returns the file name. */
export async function downloadBackup(): Promise<string> {
  const b = await createBackup(__APP_VERSION__);
  const name = backupFileName(b);
  download(JSON.stringify(b), name, 'application/json');
  await updateSettings({ lastBackupAt: b.exportedAt });
  return name;
}
