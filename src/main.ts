import '@fontsource-variable/inter';
import '@fontsource-variable/cairo';
import './styles/tokens.css';
import './styles/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { initSettings } from './lib/stores/settings';
import { ensureSchoolYear } from './lib/domain/semesters';
import { initSync } from './lib/stores/sync';

// Ask the browser to keep our IndexedDB data (avoid eviction under storage pressure).
navigator.storage?.persist?.().catch(() => {});

Promise.all([initSettings(), ensureSchoolYear()]).catch(console.error).finally(() => {
  mount(App, { target: document.getElementById('app')! });
  initSync(); // resumes sync only if this device signed in before
});
