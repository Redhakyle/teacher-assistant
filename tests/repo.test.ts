import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { TeacherDB, _setDb, db } from '../src/lib/db/db';
import { save, saveMany, patch, softDelete, restore, all, pendingChanges } from '../src/lib/db/repo';
import { ulid } from '../src/lib/db/ulid';
import type { SchoolClass } from '../src/lib/db/types';

beforeEach(async () => { _setDb(new TeacherDB('test-' + Math.random())); });

describe('repository', () => {
  it('assigns id/timestamps and queues an outbox entry', async () => {
    const c = await save<SchoolClass>('classes', { name: '2AS Lit', level: 2, stream: 'Lit', weeklyHours: 4 });
    expect(c.id).toHaveLength(26);
    expect(c.updatedAt).toBeGreaterThan(0);
    expect(await pendingChanges()).toBe(1);
    expect((await db.classes.get(c.id))?.name).toBe('2AS Lit');
  });
  it('patch bumps updatedAt; soft delete hides and restore brings back', async () => {
    const [c] = await saveMany<SchoolClass>('classes', [{ name: 'A', level: 1, stream: '', weeklyHours: 3 }]);
    await new Promise((r) => setTimeout(r, 5));
    await patch<SchoolClass>('classes', c.id, { name: 'B' });
    const after = await db.classes.get(c.id);
    expect(after?.name).toBe('B');
    expect(after!.updatedAt).toBeGreaterThan(c.updatedAt);
    await softDelete('classes', [c.id]);
    expect(await all('classes')).toHaveLength(0);
    await restore('classes', [c.id]);
    expect(await all('classes')).toHaveLength(1);
  });
  it('ulids are unique and time-sortable', () => {
    const a = ulid(1000), b = ulid(2000);
    expect(a < b).toBe(true);
    expect(new Set(Array.from({ length: 1000 }, () => ulid())).size).toBe(1000);
  });
});
