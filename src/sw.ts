/// <reference lib="webworker" />
// Service worker: precaches every built asset so the app works fully offline after first load.
// Phase 5 adds reminder notifications here.
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// Offline fallback: any navigation is served the cached app shell.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// ---------- Reminder notifications ----------
// There is no server: the app shows notifications itself while open, and on Android (installed app, Chrome)
// Periodic Background Sync wakes this worker about twice a day to check for due reminders.
import { dueReminders, getNotified, addNotified, iso, REMINDER_WORDS } from './lib/domain/reminders';
import type { CalendarItem } from './lib/db/types';

function readStore<T>(store: string): Promise<T[]> {
  return new Promise((resolve) => {
    const req = indexedDB.open('teacher-assistant');
    req.onerror = () => resolve([]);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(store)) { db.close(); return resolve([]); }
      const q = db.transaction(store, 'readonly').objectStore(store).getAll();
      q.onsuccess = () => { resolve(q.result as T[]); db.close(); };
      q.onerror = () => { resolve([]); db.close(); };
    };
  });
}

async function checkReminders() {
  const [settings] = await readStore<{ id: string; language?: string; notifications?: { enabled: boolean } }>('settings');
  if (!settings?.notifications?.enabled || Notification.permission !== 'granted') return;
  const items = (await readStore<CalendarItem>('calendarItems')).filter((i) => !i.deleted);
  const now = new Date();
  const seen = await getNotified();
  const fresh = dueReminders(items, now).filter((r) => !seen.has(r.key));
  const w = REMINDER_WORDS[settings.language === 'ar' ? 'ar' : 'en'];
  for (const r of fresh) {
    await self.registration.showNotification(r.item.title, {
      body: w[r.kind] + (r.item.time ? ' · ' + r.item.time : ''),
      tag: r.key, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './#/calendar' }, lang: settings.language
    });
  }
  if (fresh.length) await addNotified(fresh.map((r) => r.key), iso(now));
}

self.addEventListener('periodicsync', (e: Event) => {
  const ev = e as ExtendableEvent & { tag: string };
  if (ev.tag === 'ta-reminders') ev.waitUntil(checkReminders());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data?.url as string) ?? './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins[0] as WindowClient | undefined;
    if (w) { await w.focus(); await w.navigate(url).catch(() => undefined); }
    else await self.clients.openWindow(url);
  })());
});
