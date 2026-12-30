<script lang="ts">
  import { route, go } from '../stores/router';
  import { t, type Key } from '../i18n';
  import Icon, { type IconName } from './Icon.svelte';
  import SyncChip from './SyncChip.svelte';

  let { onplus }: { onplus: () => void } = $props();

  const items: { path: string; icon: IconName; key: Key }[] = [
    { path: 'classes', icon: 'classes', key: 'nav.classes' },
    { path: 'dashboard', icon: 'dashboard', key: 'nav.dashboard' },
    { path: 'calendar', icon: 'calendar', key: 'nav.calendar' },
    { path: 'private', icon: 'private', key: 'nav.private' },
    { path: 'more', icon: 'more', key: 'nav.more' }
  ];
  // Sub-pages reached from More keep "More" highlighted.
  const owner: Record<string, string> = { settings: 'more', seating: 'more', timetable: 'more', timer: 'more', export: 'more', backup: 'more', class: 'classes', student: 'classes', assess: 'classes', vip: 'private', grades: 'classes', grade: 'classes', scoring: 'more', analytics: 'dashboard' };
  let active = $derived(owner[$route.path] ?? $route.path);
</script>

<!-- Phone / tablet: floating pill bar with a round + in the centre -->
<nav class="pill" aria-label={$t('nav.main')}>
  {#each items.slice(0, 2) as it (it.path)}
    <button class="item" class:on={active === it.path} class:vip={it.path === 'private'} aria-current={active === it.path ? 'page' : undefined} onclick={() => go(it.path)}>
      <span class="ic"><Icon name={it.icon} /></span><span class="lbl">{$t(it.key)}</span>
    </button>
  {/each}
  <button class="plus" onclick={onplus} aria-label={$t('nav.quickAdd')}><Icon name="plus" size={28} stroke={2.4} /></button>
  {#each items.slice(2) as it (it.path)}
    <button class="item" class:on={active === it.path} class:vip={it.path === 'private'} aria-current={active === it.path ? 'page' : undefined} onclick={() => go(it.path)}>
      <span class="ic"><Icon name={it.icon} /></span><span class="lbl">{$t(it.key)}</span>
    </button>
  {/each}
</nav>

<!-- Laptop: start-side sidebar (left in English, right in Arabic) -->
<aside class="side" aria-label={$t('nav.main')}>
  <div class="brand">
    <img src="icons/icon.svg" alt="" width="40" height="40" />
    <strong>{$t('app.name')}</strong>
  </div>
  <button class="btn add" onclick={onplus}><Icon name="plus" size={20} stroke={2.4} />{$t('nav.quickAdd')}</button>
  <ul>
    {#each items as it (it.path)}
      <li>
        <button class="srow" class:on={active === it.path} class:vip={it.path === 'private'} aria-current={active === it.path ? 'page' : undefined} onclick={() => go(it.path)}>
          <Icon name={it.icon} /><span>{$t(it.key)}</span>
        </button>
      </li>
    {/each}
  </ul>
  <div class="foot"><SyncChip /></div>
</aside>

<style>
  .pill {
    position: fixed; z-index: 50; inset-inline: 10px; bottom: calc(10px + env(safe-area-inset-bottom));
    max-width: 520px; margin-inline: auto; height: var(--nav-h);
    display: grid; grid-template-columns: repeat(2, 1fr) 72px repeat(3, 1fr); align-items: center;
    background: var(--surface); border-radius: 999px; box-shadow: var(--shadow-nav); padding: 0 6px;
  }
  :global([data-theme='dark']) .pill { background: var(--surface-2); }
  .item {
    border: 0; background: none; color: var(--text-3); min-height: 60px; padding: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    font-size: .68rem; font-weight: 650; transition: color var(--dur) var(--ease);
  }
  .item .ic { width: 46px; height: 32px; border-radius: 999px; display: grid; place-items: center; transition: background var(--dur) var(--ease), transform var(--dur) var(--ease); }
  .item.on { color: var(--accent); }
  .item.on .ic { background: var(--accent-soft); transform: translateY(-1px); }
  .item.vip.on { color: var(--gold); }
  .item.vip.on .ic { background: var(--gold-soft); }
  .lbl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .plus {
    justify-self: center; width: 58px; height: 58px; border-radius: 50%; border: 0;
    background: var(--hero); color: #fff; display: grid; place-items: center;
    box-shadow: 0 6px 16px rgba(0,0,0,.22); transition: transform var(--dur) var(--ease);
  }
  :global([data-theme='dark']) .plus { background: var(--accent); color: var(--on-accent); }
  .plus:active { transform: scale(.92) rotate(90deg); }

  .side { display: none; }
  @media (min-width: 900px) {
    .pill { display: none; }
    .side {
      display: flex; flex-direction: column; gap: 18px; position: fixed; inset-block: 0; inset-inline-start: 0;
      width: var(--sidebar-w); padding: 24px 16px; background: var(--surface); border-inline-end: 1px solid var(--line); z-index: 40;
    }
    .brand { display: flex; align-items: center; gap: 12px; padding: 0 8px; font-size: 1.05rem; }
    .brand img { border-radius: 12px; }
    .add { width: 100%; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
    .srow {
      width: 100%; min-height: 50px; border: 0; background: none; border-radius: 14px; padding: 0 14px;
      display: flex; align-items: center; gap: 14px; color: var(--text-2); font-weight: 600; text-align: start;
      transition: background var(--dur) var(--ease), color var(--dur);
    }
    .srow:hover { background: var(--surface-2); }
    .srow.on { background: var(--accent-soft); color: var(--accent-strong); }
    .srow.vip.on { background: var(--gold-soft); color: var(--gold); }
    .foot { margin-top: auto; color: var(--text-2); }
    .foot :global(.chip) { background: var(--surface-2); }
  }
</style>
