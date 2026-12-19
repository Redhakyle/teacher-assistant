import { db, HIGH_SCHOOL_TABLES, PRIVATE_TABLES, SHARED_TABLES } from '../db/db';
import type { AppSettings } from '../domain/settings';

/**
 * Backup and restore. A backup is one JSON file with every table of both sections (including
 * soft-deleted rows, so deletions survive a restore), the settings and student photos (stored as
 * data URLs inside student records).
 *
 * Restore has two modes:
 *  - merge:   a record is written when it is missing locally or the backup copy is newer (updatedAt).
 *             Nothing is deleted.
 *  - replace: local data becomes exactly the backup. Local records not in the backup are soft-deleted;
 *             restored records get a fresh updatedAt so that the restored state also wins on other
 *             devices through sync (last write wins).
 * Every written record is queued in the outbox, like any other change.
 */
export const BACKUP_FORMAT = 1;
export const BACKUP_TABLES = [...HIGH_SCHOOL_TABLES, ...PRIVATE_TABLES, ...SHARED_TABLES] as const;
type TableName = (typeof BACKUP_TABLES)[number];
type Row = { id: string; updatedAt: number; createdAt?: number; deleted?: 0 | 1; [k: string]: unknown };
type SettingsRow = Partial<AppSettings> & { id: 'app'; updatedAt: number };

export interface BackupFile {
  app: 'teacher-assistant';
  format: number;
  appVersion: string;
  exportedAt: number;
  tables: Partial<Record<TableName, Row[]>>;
  settings?: SettingsRow;
}

export async function createBackup(appVersion: string): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const t of BACKUP_TABLES) tables[t] = (await db.table(t).toArray()) as Row[];
  const settings = (await db.settings.get('app')) as SettingsRow | undefined;
  return { app: 'teacher-assistant', format: BACKUP_FORMAT, appVersion, exportedAt: Date.now(), tables, ...(settings ? { settings } : {}) };
}

const pad = (n: number) => String(n).padStart(2, '0');
/** teacher-assistant-backup-v1-2026-12-13-1530.json (format version + local time stamp). */
export function backupFileName(b: Pick<BackupFile, 'format' | 'exportedAt'>) {
  const d = new Date(b.exportedAt);
  return `teacher-assistant-backup-v${b.format}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

export type ParseResult = { ok: true; backup: BackupFile } | { ok: false; error: 'json' | 'notBackup' | 'newer' | 'invalid'; detail?: string };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Validate a backup file before anything is written. Unknown tables are ignored. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'json' }; }
  if (!isObj(raw) || raw.app !== 'teacher-assistant' || !isObj(raw.tables)) return { ok: false, error: 'notBackup' };
  if (typeof raw.format !== 'number' || raw.format < 1) return { ok: false, error: 'invalid', detail: 'format' };
  if (raw.format > BACKUP_FORMAT) return { ok: false, error: 'newer' };
  const tables: BackupFile['tables'] = {};
  for (const t of BACKUP_TABLES) {
    const rows = (raw.tables as Record<string, unknown>)[t];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) return { ok: false, error: 'invalid', detail: t };
    const ids = new Set<string>();
    for (const r of rows) {
      if (!isObj(r) || typeof r.id !== 'string' || !r.id || r.id.length > 200 || typeof r.updatedAt !== 'number' || !Number.isFinite(r.updatedAt)) {
        return { ok: false, error: 'invalid', detail: t };
      }
      if (r.deleted !== undefined && r.deleted !== 0 && r.deleted !== 1) return { ok: false, error: 'invalid', detail: t };
      if (ids.has(r.id)) return { ok: false, error: 'invalid', detail: `${t}: ${r.id}` };
      ids.add(r.id);
    }
    tables[t] = rows as Row[];
  }
  let settings: SettingsRow | undefined;
  if (raw.settings !== undefined) {
    if (!isObj(raw.settings)) return { ok: false, error: 'invalid', detail: 'settings' };
    settings = { ...(raw.settings as object), id: 'app', updatedAt: Number(raw.settings.updatedAt) || 0 } as SettingsRow;
  }
  return {
    ok: true,
    backup: {
      app: 'teacher-assistant', format: raw.format, appVersion: String(raw.appVersion ?? ''),
      exportedAt: Number(raw.exportedAt) || 0, tables, ...(settings ? { settings } : {})
    }
  };
}

/** Live (not deleted) record counts per table, for the preview. */
export function countLive(b: BackupFile): Record<TableName, number> & { photos: number } {
  const out = { photos: 0 } as Record<TableName, number> & { photos: number };
  for (const t of BACKUP_TABLES) out[t] = (b.tables[t] ?? []).filter((r) => !r.deleted).length;
  out.photos = (b.tables.students ?? []).filter((r) => !r.deleted && typeof r.photo === 'string' && r.photo).length;
  return out;
}

export async function restoreBackup(b: BackupFile, mode: 'merge' | 'replace'): Promise<{ written: number; removed: number }> {
  const now = Date.now();
  let written = 0, removed = 0;
  const tbls = [...BACKUP_TABLES.map((t) => db.table(t)), db.settings, db.outbox];
  await db.transaction('rw', tbls, async () => {
    for (const t of BACKUP_TABLES) {
      const table = db.table(t);
      const incoming = b.tables[t] ?? [];
      const local = new Map(((await table.toArray()) as Row[]).map((r) => [r.id, r]));
      let put: Row[];
      if (mode === 'merge') {
        put = incoming.filter((r) => { const l = local.get(r.id); return !l || r.updatedAt > l.updatedAt; });
      } else {
        put = incoming.map((r) => ({ ...r, updatedAt: Math.max(now, r.updatedAt + 1) }));
        const keep = new Set(incoming.map((r) => r.id));
        const gone = [...local.values()].filter((r) => !keep.has(r.id) && !r.deleted).map((r) => ({ ...r, deleted: 1 as const, updatedAt: now }));
        removed += gone.length;
        put = put.concat(gone);
      }
      if (!put.length) continue;
      await table.bulkPut(put);
      await db.outbox.bulkAdd(put.map((r) => ({ table: t, id: r.id, at: now })));
      written += put.length;
    }
    written -= removed;
    if (b.settings) {
      const cur = (await db.settings.get('app')) as SettingsRow | undefined;
      if (mode === 'replace' || !cur || b.settings.updatedAt > cur.updatedAt) {
        // Notification permission belongs to this device, so it is never taken from a backup.
        const next = { ...b.settings, id: 'app', updatedAt: mode === 'replace' ? now : b.settings.updatedAt, notifications: cur?.notifications ?? { enabled: false } };
        await db.settings.put(next as never);
        await db.outbox.add({ table: 'settings', id: 'app', at: now });
      }
    }
  });
  return { written, removed };
}
