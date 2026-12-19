import '@fontsource-variable/inter';
import '@fontsource-variable/cairo';
import './styles/tokens.css';
import './styles/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { initSettings } from './lib/stores/settings';
import { ensureSchoolYear } from './lib/domain/semesters';
import { initSync } from './lib/stores/sync';
import { listStudents } from './lib/stores/data';
import { ensureStudentOrder } from './lib/domain/school';
import { purgeExpired } from './lib/domain/trash';
import { watchTimetableData } from './lib/domain/timetableMigrate';

// Ask the browser to keep our IndexedDB data (avoid eviction under storage pressure).
navigator.storage?.persist?.().catch(() => {});

Promise.all([initSettings(), ensureSchoolYear()]).catch(console.error).finally(() => {
  mount(App, { target: document.getElementById('app')! });
  initSync(); // resumes sync only if this device signed in before
  watchStudentOrder();
  watchTimetableData();
  // Recently deleted: erase items older than 30 days (never younger ones). Late, so startup stays fast.
  setTimeout(() => { purgeExpired().catch(console.error); }, 8000);
});

/**
 * Students without a list `order` (data from before Phase 4, an old backup, or a student added by an
 * older app version on another device) get one once, shortly after they appear. Debounced so a sync
 * pull or a restore that arrives in batches is numbered in one go. Never touches numbered students.
 */
function watchStudentOrder() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  listStudents.subscribe((list) => {
    if (!list.some((s) => typeof s.order !== 'number')) return;
    clearTimeout(timer);
    timer = setTimeout(() => { ensureStudentOrder().catch(console.error); }, 1500);
  });
}

