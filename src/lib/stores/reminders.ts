import { readable, derived, writable, get } from 'svelte/store';
import { db } from '../db/db';
import { live } from './data';
import { settings, updateSettings } from './settings';
import { dueReminders, getNotified, addNotified, iso, type DueReminder } from '../domain/reminders';
import type { CalendarItem } from '../db/types';

/** Ticks every minute so reminders become due while the app stays open. */
const now = readable(new Date(), (set) => { const t = setInterval(() => set(new Date()), 60_000); return () => clearInterval(t); });

export const calendarItems = live<CalendarItem[]>(async () => (await db.calendarItems.toArray()).filter((i) => !i.deleted), []);
export const due = derived([calendarItems, now], ([$items, $now]) => dueReminders($items, $now));

// Banner dismissals are per device (localStorage); keys for past days are dropped.
const DKEY = 'ta.dismissed';
const loadDismissed = () => { try { return new Set<string>(JSON.parse(localStorage.getItem(DKEY) ?? '[]')); } catch { return new Set<string>(); } };
export const dismissed = writable(loadDismissed());
export function dismiss(keys: string[]) {
  dismissed.update((s) => {
    const n = new Set([...s, ...keys].filter((k) => k.slice(-10) >= iso(new Date())));
    localStorage.setItem(DKEY, JSON.stringify([...n]));
    return n;
  });
}
/** Due reminders the teacher has not dismissed yet: shown in the banner and as the bell badge. */
export const pending = derived([due, dismissed], ([$due, $d]) => $due.filter((r) => !$d.has(r.key)));

export type NotifyStatus = 'unsupported' | 'default' | 'denied' | 'granted';
export const notifySupported = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;
export const notifyStatus = (): NotifyStatus => (notifySupported() ? Notification.permission : 'unsupported');

/** Ask for permission only now, when the teacher switches notifications on. */
export async function enableNotifications(): Promise<NotifyStatus> {
  if (!notifySupported()) return 'unsupported';
  const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (p !== 'granted') return p;
  await updateSettings({ notifications: { enabled: true } });
  await registerBackgroundCheck();
  return 'granted';
}
export async function disableNotifications() {
  await updateSettings({ notifications: { enabled: false } });
  try { const r = await navigator.serviceWorker.ready; await (r as any).periodicSync?.unregister('ta-reminders'); } catch { /* not supported */ }
}

/** Periodic Background Sync: Chrome on Android, installed app only. Returns whether it is active. */
export async function registerBackgroundCheck(): Promise<boolean> {
  try {
    const r = await navigator.serviceWorker.ready;
    const ps = (r as any).periodicSync;
    if (!ps) return false;
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' as PermissionName });
    if (st.state !== 'granted') return false;
    await ps.register('ta-reminders', { minInterval: 12 * 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}

/** While the app is open: show a system notification once for each newly due reminder. */
export function startReminderNotifier(t: (k: 'reminder.day' | 'reminder.week' | 'reminder.today') => string) {
  return due.subscribe(async ($due) => {
    if (!get(settings).notifications.enabled || notifyStatus() !== 'granted' || !$due.length) return;
    const seen = await getNotified();
    const fresh = $due.filter((r: DueReminder) => !seen.has(r.key));
    if (!fresh.length) return;
    await addNotified(fresh.map((r) => r.key), iso(new Date()));
    const reg = await navigator.serviceWorker.getRegistration();
    for (const r of fresh) {
      const opts = { body: t(`reminder.${r.kind}`) + (r.item.time ? ' · ' + r.item.time : ''), tag: r.key, icon: 'icons/icon-192.png', data: { url: './#/calendar' } };
      if (reg) await reg.showNotification(r.item.title, opts); else new Notification(r.item.title, opts);
    }
  });
}
