<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { go } from '../lib/stores/router';
  import Icon, { type IconName } from '../lib/ui/Icon.svelte';
  const rows: { key: Key; icon: IconName; tone: string; to: string }[] = [
    { key: 'more.analytics', icon: 'dashboard', tone: 'pink', to: 'analytics' },
    { key: 'more.seating', icon: 'seating', tone: 'teal', to: 'seating' },
    { key: 'more.timetable', icon: 'timetable', tone: 'blue', to: 'timetable' },
    { key: 'more.timer', icon: 'timer', tone: 'mint', to: 'timer' },
    { key: 'more.export', icon: 'export', tone: 'orange', to: 'export' },
    { key: 'more.settings', icon: 'settings', tone: 'mint', to: 'settings' },
    { key: 'more.backup', icon: 'backup', tone: 'lilac', to: 'backup' },
    { key: 'more.trash', icon: 'trash', tone: 'yellow', to: 'trash' },
    { key: 'more.language', icon: 'language', tone: 'pink', to: 'settings' }
  ];
</script>

<div class="page">
  <div class="page-title"><h1>{$t('more.title')}</h1></div>
  <ul class="card list">
    {#each rows as r (r.key)}
      <li>
        <button onclick={() => go(r.to)} style="--tile:var(--{r.tone}); --ink:var(--{r.tone}-ink)">
          <span class="b"><Icon name={r.icon} size={20} /></span>
          <span class="l">{$t(r.key)}</span>
          <span class="c"><Icon name="chevron" size={18} /></span>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .list { list-style: none; margin: 0; padding: 6px; }
  li + li { border-top: 1px solid var(--line); }
  button { width: 100%; min-height: 60px; border: 0; background: none; display: flex; align-items: center; gap: 14px; padding: 6px 10px; text-align: start; border-radius: 14px; font-weight: 600; }
  button:hover { background: var(--surface-2); }
  .b { width: 40px; height: 40px; border-radius: 12px; background: var(--tile); color: var(--ink); display: grid; place-items: center; }
  .l { flex: 1; }
  .c { color: var(--text-3); }
</style>
