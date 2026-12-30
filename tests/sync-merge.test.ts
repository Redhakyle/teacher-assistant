import { describe, it, expect } from 'vitest';
import rules from '../firestore.rules?raw';
import { toRemote, fromRemote, remoteWins, dedupeOutbox, laterCursor, SYNC_TABLES } from '../src/lib/sync/merge';

describe('sync merge rules', () => {
  it('last write wins on updatedAt; a tie keeps the local copy', () => {
    expect(remoteWins(undefined, { updatedAt: 1 })).toBe(true);
    expect(remoteWins({ updatedAt: 5 }, { updatedAt: 6 })).toBe(true);
    expect(remoteWins({ updatedAt: 6 }, { updatedAt: 5 })).toBe(false);
    expect(remoteWins({ updatedAt: 6 }, { updatedAt: 6 })).toBe(false);
  });
  it('drops undefined fields and keeps device-only settings off the cloud', () => {
    expect(toRemote('students', { id: 'a', updatedAt: 1, photo: undefined, name: 'Amina' })).toEqual({ id: 'a', updatedAt: 1, name: 'Amina' });
    const s = toRemote('settings', { id: 'app', updatedAt: 2, language: 'ar', notifications: { enabled: true } });
    expect(s).toEqual({ id: 'app', updatedAt: 2, language: 'ar' });
  });
  it('a pulled settings record keeps this device\'s notification choice', () => {
    const r = fromRemote('settings', { id: 'app', updatedAt: 3, language: 'en', _serverAt: 'x' }, { id: 'app', updatedAt: 1, notifications: { enabled: true } });
    expect(r).toEqual({ id: 'app', updatedAt: 3, language: 'en', notifications: { enabled: true } });
    expect(fromRemote('students', { id: 's', updatedAt: 1, _serverAt: 'x' })).toEqual({ id: 's', updatedAt: 1 });
  });
  it('sends each record once however many times it changed', () => {
    const g = dedupeOutbox([{ seq: 1, table: 'students', id: 'a' }, { seq: 2, table: 'students', id: 'a' }, { seq: 3, table: 'classes', id: 'a' }]);
    expect(g).toEqual([{ table: 'students', id: 'a', seqs: [1, 2] }, { table: 'classes', id: 'a', seqs: [3] }]);
  });
  it('cursor keeps the newest server time, to the nanosecond', () => {
    expect(laterCursor(null, { seconds: 5, nanoseconds: 1 })).toEqual({ seconds: 5, nanoseconds: 1 });
    expect(laterCursor({ seconds: 5, nanoseconds: 9 }, { seconds: 5, nanoseconds: 2 })).toEqual({ seconds: 5, nanoseconds: 9 });
    expect(laterCursor({ seconds: 5, nanoseconds: 9 }, { seconds: 6, nanoseconds: 0 })).toEqual({ seconds: 6, nanoseconds: 0 });
  });
  it('syncs every local table, including private ones and settings', () => {
    expect(SYNC_TABLES).toContain('assessmentEvents');
    expect(SYNC_TABLES).toContain('privatePayments');
    expect(SYNC_TABLES).toContain('settings');
    expect(SYNC_TABLES).toContain('caBases');
    expect(SYNC_TABLES).toContain('trash');
    expect(SYNC_TABLES).toContain('timetableSessions');
    expect(SYNC_TABLES).toContain('lessonTemplates');
    expect(SYNC_TABLES.length).toBe(20);
  });
  it('firestore.rules allows exactly the tables the app syncs', () => {
    const list = rules.match(/t in \[([^\]]+)\]/)![1].match(/'([^']+)'/g)!.map((x) => x.slice(1, -1));
    expect(list.sort()).toEqual([...SYNC_TABLES].sort());
  });
});
