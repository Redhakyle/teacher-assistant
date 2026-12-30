// Two "devices" (a phone and a laptop) syncing through the Auth + Firestore emulators: npm run test:emulator
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, disableNetwork, enableNetwork, terminate, type Firestore } from 'firebase/firestore';
import { TeacherDB, _setDb } from '../src/lib/db/db';
import { save, patch } from '../src/lib/db/repo';
import { SyncEngine, type KV } from '../src/lib/sync/engine';
import type { AssessmentEvent, Student } from '../src/lib/db/types';
import { createClass } from '../src/lib/domain/school';
import { addSession } from '../src/lib/domain/sessions';
import { createTemplate, updateTemplate, deleteTemplate } from '../src/lib/domain/lessonTemplates';
import { ensureTimetableData } from '../src/lib/domain/timetableMigrate';

const PROJECT = 'demo-teacher-assistant';
const mapKV = (): KV => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };

interface Device { name: string; app: FirebaseApp; fs: Firestore; db: TeacherDB; engine: SyncEngine }
let phone: Device, laptop: Device;
const email = `teacher${Date.now()}@example.test`;

async function device(name: string, create: boolean): Promise<Device> {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com` }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
  connectFirestoreEmulator(fs, '127.0.0.1', 8080);
  const user = create ? (await createUserWithEmailAndPassword(auth, email, 'correct horse 1')).user : (await signInWithEmailAndPassword(auth, email, 'correct horse 1')).user;
  const db = new TeacherDB(name + Math.random());
  const engine = new SyncEngine(db, fs, user.uid, mapKV());
  engine.start();
  return { name, app, fs, db, engine };
}
/** Run a local write on one device (the repo writes to "the" database). */
async function on<T>(d: Device, fn: () => Promise<T>) { _setDb(d.db); return fn(); }
async function until(check: () => Promise<boolean>, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timed out waiting for sync');
}

beforeAll(async () => { phone = await device('phone', true); laptop = await device('laptop', false); }, 30000);
afterAll(async () => { for (const d of [phone, laptop]) { d.engine.stop(); await terminate(d.fs); await deleteApp(d.app); } });

describe('sync between two devices', () => {
  it('changes made offline on the phone appear on the laptop after reconnecting', async () => {
    await disableNetwork(phone.fs); // airplane mode
    const cls = await on(phone, () => save('classes', { name: '2AS Lit 1', level: 2, stream: 'Lit', weeklyHours: 3 } as never));
    const st = await on(phone, () => save<Student>('students', { classId: cls.id, name: 'أمينة تواتي', notes: '', active: true } as never));
    expect(await phone.db.outbox.count()).toBeGreaterThanOrEqual(2); // waiting on the phone
    expect(await laptop.db.students.get(st.id)).toBeUndefined();

    await enableNetwork(phone.fs); // back online
    await phone.engine.push();
    expect(await phone.db.outbox.count()).toBe(0);
    await until(async () => !!(await laptop.db.students.get(st.id)));
    expect((await laptop.db.students.get(st.id))!.name).toBe('أمينة تواتي');
    expect((await laptop.db.classes.get(cls.id))!.name).toBe('2AS Lit 1');
  }, 30000);

  it('two devices tapping the same student both keep their taps', async () => {
    const st = await on(phone, () => save<Student>('students', { classId: 'c', name: 'Anis', notes: '', active: true } as never));
    await phone.engine.push();
    await until(async () => !!(await laptop.db.students.get(st.id)));

    // Both offline, both tap the same student, then both reconnect.
    await disableNetwork(phone.fs); await disableNetwork(laptop.fs);
    const tap = (category: string, value: number) => ({ studentId: st.id, classId: 'c', semesterId: 's1', category, value, kind: 'tap', date: '2026-12-13' });
    await on(phone, () => save<AssessmentEvent>('assessmentEvents', tap('participation', 1) as never));
    await on(phone, () => save<AssessmentEvent>('assessmentEvents', tap('behavior', -1) as never));
    await on(laptop, () => save<AssessmentEvent>('assessmentEvents', tap('participation', 1) as never));
    await enableNetwork(phone.fs); await enableNetwork(laptop.fs);
    await Promise.all([phone.engine.push(), laptop.engine.push()]);

    const taps = (d: Device) => d.db.assessmentEvents.where('[studentId+semesterId]').equals([st.id, 's1']).count();
    await until(async () => (await taps(phone)) === 3 && (await taps(laptop)) === 3);
    expect(await taps(phone)).toBe(3);
    expect(await taps(laptop)).toBe(3);
  }, 30000);

  it('an old offline edit does not overwrite a newer one (last-write-wins)', async () => {
    const st = await on(phone, () => save<Student>('students', { classId: 'c', name: 'Ilyes', notes: '', active: true } as never));
    await phone.engine.push();
    await until(async () => !!(await laptop.db.students.get(st.id)));

    await disableNetwork(phone.fs);
    await on(phone, () => patch<Student>('students', st.id, { name: 'Ilyes (old phone edit)' }));
    await new Promise((r) => setTimeout(r, 20));
    await on(laptop, () => patch<Student>('students', st.id, { name: 'Ilyes Mansouri' })); // newer
    await laptop.engine.push();
    await enableNetwork(phone.fs);
    await phone.engine.push(); // refused by the rules: the cloud copy is newer

    await until(async () => (await phone.db.students.get(st.id))!.name === 'Ilyes Mansouri');
    expect((await laptop.db.students.get(st.id))!.name).toBe('Ilyes Mansouri');
    expect(await phone.db.outbox.count()).toBe(0);
  }, 30000);

  it('Update 6: a class and its session made offline sync once, with no duplicates', async () => {
    await disableNetwork(phone.fs); // airplane mode
    const cls = await on(phone, () => createClass({ name: '1AS Sci 2', level: 1, stream: 'Sci', weeklyHours: 3, color: '#0072B2' }));
    const ses = await on(phone, () => addSession({ classId: cls.id, weekday: 0, startMin: 480, endMin: 540, room: '12',
      recurrence: { type: 'weekly', startDate: '2026-12-27' } }));
    await on(phone, () => ensureTimetableData()); // the migration bridge must not add a second copy
    expect(await laptop.db.timetableSessions.get(ses.id)).toBeUndefined();

    await enableNetwork(phone.fs); // back online
    await phone.engine.push();
    expect(await phone.db.outbox.count()).toBe(0);
    await until(async () => !!(await laptop.db.timetableSessions.get(ses.id)));
    await on(laptop, () => ensureTimetableData());
    await laptop.engine.push();
    await phone.engine.push();

    for (const d of [phone, laptop]) {
      const rows = (await d.db.timetableSessions.toArray()).filter((s) => s.classId === cls.id && !s.deleted);
      expect(rows.map((r) => r.id)).toEqual([ses.id]);
      expect((await d.db.classes.toArray()).filter((c) => c.name === '1AS Sci 2').length).toBe(1);
      expect((await d.db.classes.get(cls.id))!.color).toBe('#0072B2');
    }
    expect((await laptop.db.timetableSessions.get(ses.id))!.recurrence).toEqual({ type: 'weekly', startDate: '2026-12-27' });
  }, 30000);

  it('Lesson Timer: a template made offline syncs, then its edit and its deletion', async () => {
    const stage = (name: string, minutes: number) => ({ id: name, name, minutes, color: '#0072B2', icon: 'clock' });
    await disableNetwork(phone.fs); // airplane mode
    const tpl = await on(phone, () => createTemplate('Reading lesson', [stage('Warm-up', 5), stage('Read', 25)]));
    expect(await laptop.db.lessonTemplates.get(tpl.id)).toBeUndefined();
    await enableNetwork(phone.fs);
    await phone.engine.push();
    expect(await phone.db.outbox.count()).toBe(0);
    await until(async () => !!(await laptop.db.lessonTemplates.get(tpl.id)));
    expect((await laptop.db.lessonTemplates.get(tpl.id))!.stages).toEqual(tpl.stages);

    await on(laptop, () => updateTemplate(tpl.id, { name: 'Reading 2', stages: [stage('Read', 40)] }));
    await laptop.engine.push();
    await until(async () => (await phone.db.lessonTemplates.get(tpl.id))!.name === 'Reading 2');
    expect((await phone.db.lessonTemplates.get(tpl.id))!.stages.map((s) => s.minutes)).toEqual([40]);

    await on(phone, () => deleteTemplate(tpl.id));
    await phone.engine.push();
    await until(async () => (await laptop.db.lessonTemplates.get(tpl.id))!.deleted === 1);
  }, 30000);

  it('a deletion syncs as a soft delete', async () => {
    const st = await on(laptop, () => save<Student>('students', { classId: 'c', name: 'Yasmine', notes: '', active: true } as never));
    await laptop.engine.push();
    await until(async () => !!(await phone.db.students.get(st.id)));
    await on(laptop, () => patch<Student>('students', st.id, { deleted: 1 }));
    await laptop.engine.push();
    await until(async () => (await phone.db.students.get(st.id))?.deleted === 1);
  }, 30000);
});
