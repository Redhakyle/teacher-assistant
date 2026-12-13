<script lang="ts">
  import { slide } from 'svelte/transition';
  import { t } from '../i18n';
  import { settings } from '../stores/settings';
  import { classes } from '../stores/data';
  import { go } from '../stores/router';
  import Icon from './Icon.svelte';

  // Gentle reminder when the last backup is older than 30 days (or, with no backup yet, when the
  // oldest class is older than 30 days). "Later" hides it for 7 days on this device.
  const DAY = 86_400_000;
  const KEY = 'ta.backup.snooze';
  let snoozed = $state(Number(localStorage.getItem(KEY) || 0) > Date.now());
  let since = $derived($settings.lastBackupAt ?? Math.min(...$classes.map((c) => c.createdAt)));
  let days = $derived(Number.isFinite(since) ? Math.floor((Date.now() - since) / DAY) : 0);
  let show = $derived(!snoozed && $classes.length > 0 && days > 30);
  function later() { localStorage.setItem(KEY, String(Date.now() + 7 * DAY)); snoozed = true; }
</script>

{#if show}
  <div class="nudge card" role="status" transition:slide={{ duration: 200 }}>
    <span class="ic"><Icon name="backup" size={20} /></span>
    <p>{$settings.lastBackupAt ? $t('bk.nudge', { n: days }) : $t('bk.nudgeNever')}</p>
    <div class="acts">
      <button class="btn" onclick={() => go('backup')}>{$t('bk.nudgeGo')}</button>
      <button class="btn ghost" onclick={later}>{$t('bk.later')}</button>
    </div>
  </div>
{/if}

<style>
  .nudge { display: grid; grid-template-columns: auto 1fr; gap: 10px 12px; align-items: center; margin-bottom: 14px; }
  .ic { width: 40px; height: 40px; border-radius: 12px; background: var(--lilac); color: var(--lilac-ink); display: grid; place-items: center; }
  p { font-size: .92rem; }
  .acts { grid-column: 1 / -1; display: flex; gap: 8px; flex-wrap: wrap; }
  .acts .btn { min-height: 40px; }
</style>
