import { writable, derived, get } from 'svelte/store';
import { liveQuery } from 'dexie';
import { db } from '../db/db';
import { online } from './online';
import { initSettings, settings } from './settings';
import { SYNC_TABLES, cursorKey } from '../sync/merge';
import type { SyncEngine } from '../sync/engine';
import type { FirebaseHandle } from '../sync/firebase';

/**
 * App-side sync state. The Firebase SDK is loaded only when sync is set up (keys in the build)
 * and the teacher has signed in on this device, so until then nothing leaves the device.
 */
const env = import.meta.env;
const EMULATOR = env.VITE_FIREBASE_EMULATOR === 'true';
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || (EMULATOR ? 'demo-key' : ''),
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID || (EMULATOR ? 'demo-teacher-assistant' : ''),
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID
};
export const syncConfigured = !!config.apiKey && !!config.projectId;

/** The account this device's data belongs to (set at first sign-in). */
const BOUND = 'ta.sync.uid';
const LAST = 'ta.sync.last';

export type AuthState = 'unconfigured' | 'loading' | 'signedOut' | 'signedIn' | 'mismatch';
export const auth = writable<{ state: AuthState; email?: string; uid?: string }>({ state: syncConfigured ? 'signedOut' : 'unconfigured' });
const busy = writable(false);
const caughtUp = writable(false);
export const syncError = writable<string | null>(null);
export const rejected = writable(0);
export const lastSync = writable<number | null>(Number(localStorage.getItem(LAST)) || null);

/** Changes made on this device that the cloud doesn't have yet. */
export const pending = { subscribe: (fn: (n: number) => void) => { const s = liveQuery(() => db.outbox.count()).subscribe({ next: fn }); return () => s.unsubscribe(); } };

export type SyncPhase = 'local' | 'synced' | 'syncing' | 'offline' | 'error';
/** What the status chip shows. */
export const syncStatus = derived([auth, online, busy, caughtUp, pending, syncError], ([$a, $on, $busy, $up, $p, $err]) => {
  let phase: SyncPhase;
  if ($a.state !== 'signedIn') phase = 'local';
  else if (!$on) phase = 'offline';
  else if ($err) phase = 'error';
  else if ($busy || !$up || $p > 0) phase = 'syncing';
  else phase = 'synced';
  return { phase, pending: $p ?? 0 };
});

let fb: FirebaseHandle | null = null;
let engine: SyncEngine | null = null;
let stopWatchers: (() => void)[] = [];

async function loadFirebase() {
  if (fb) return fb;
  const [{ boot }] = await Promise.all([import('../sync/firebase')]);
  fb = boot(config, EMULATOR);
  fb.watch((u) => {
    if (!u) { stopEngine(); auth.set({ state: 'signedOut' }); return; }
    const bound = localStorage.getItem(BOUND);
    if (bound && bound !== u.uid) { stopEngine(); auth.set({ state: 'mismatch', email: u.email ?? '', uid: u.uid }); return; }
    localStorage.setItem(BOUND, u.uid);
    auth.set({ state: 'signedIn', email: u.email ?? '', uid: u.uid });
    void startEngine(u.uid);
  });
  return fb;
}

/** Called at startup: resume sync if this device was signed in before. */
export function initSync() {
  if (syncConfigured && localStorage.getItem(BOUND)) { auth.set({ state: 'loading' }); loadFirebase().catch((e) => syncError.set(String(e))); }
}

async function startEngine(uid: string) {
  stopEngine();
  const { SyncEngine } = await import('../sync/engine');
  engine = new SyncEngine(db, fb!.fs, uid, localStorage, {
    onBusy: (b) => { busy.set(b); if (!b && !get(syncError)) { const now = Date.now(); lastSync.set(now); localStorage.setItem(LAST, String(now)); } },
    onCaughtUp: () => caughtUp.set(true),
    onSettings: () => { void initSettings().then(() => mirrorPrefs()); },
    onRejected: (table, id, err) => { rejected.update((n) => n + 1); console.warn('Sync refused', table, id, err); },
    onError: (e) => syncError.set(errText(e))
  });
  engine.start();
  // Push whenever something is waiting and we're online (a short pause groups quick taps into one batch).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const kick = (delay = 1200) => { clearTimeout(timer); timer = setTimeout(() => void syncNow(), delay); };
  const u1 = pending.subscribe((n) => { if (n > 0) kick(); });
  const u2 = online.subscribe((on) => { if (on) { syncError.set(null); kick(300); } });
  stopWatchers = [u1, u2, () => clearTimeout(timer)];
}

function stopEngine() {
  engine?.stop(); engine = null;
  stopWatchers.forEach((f) => f()); stopWatchers = [];
  caughtUp.set(false); busy.set(false);
}

/** Send waiting changes now (the "Sync now" button, and automatically). */
export async function syncNow() {
  if (!engine || !navigator.onLine) return;
  syncError.set(null);
  try { await engine.push(); } catch (e) { syncError.set(errText(e)); }
}

// ---------- account ----------
export async function signIn(email: string, password: string) { await (await loadFirebase()).signIn(email.trim(), password); }
export async function signUp(email: string, password: string) { await (await loadFirebase()).signUp(email.trim(), password); }
export async function resetPassword(email: string) { await (await loadFirebase()).resetPassword(email.trim()); }

/** Sign out. With `removeData`, also delete every class, student, mark and private record from this device. */
export async function signOutDevice(removeData: boolean) {
  stopEngine();
  if (removeData) { await wipeLocal(); localStorage.removeItem(BOUND); }
  await fb?.signOut();
  if (removeData) { await fb?.destroy(); location.reload(); }
}

/** The device holds another account's data: replace it with this account's data from the cloud. */
export async function useThisAccount() {
  const a = get(auth);
  if (a.state !== 'mismatch' || !a.uid) return;
  await wipeLocal();
  localStorage.setItem(BOUND, a.uid);
  auth.set({ state: 'signedIn', email: a.email, uid: a.uid });
  void startEngine(a.uid);
}

async function wipeLocal() {
  const old = localStorage.getItem(BOUND);
  const tables = SYNC_TABLES.map((t) => db.table(t));
  await db.transaction('rw', [...tables, db.outbox], async () => { for (const t of tables) await t.clear(); await db.outbox.clear(); });
  if (old) for (const t of SYNC_TABLES) localStorage.removeItem(cursorKey(old, t));
  localStorage.removeItem(LAST); lastSync.set(null);
  await initSettings(); mirrorPrefs();
}

function mirrorPrefs() {
  const s = get(settings);
  localStorage.setItem('ta.prefs', JSON.stringify({ language: s.language, theme: s.theme, teacherName: s.teacherName }));
}

/** Firebase error code -> translation key. */
export function errText(e: unknown): string {
  const c = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'sync.err.credentials', 'auth/wrong-password': 'sync.err.credentials', 'auth/user-not-found': 'sync.err.credentials',
    'auth/invalid-email': 'sync.err.email', 'auth/email-already-in-use': 'sync.err.exists', 'auth/weak-password': 'sync.err.weak',
    'auth/network-request-failed': 'sync.err.network', 'auth/too-many-requests': 'sync.err.tooMany', 'unavailable': 'sync.err.network',
    'timeout': 'sync.err.network', 'permission-denied': 'sync.err.denied'
  };
  return map[c] ?? 'sync.err.other';
}
