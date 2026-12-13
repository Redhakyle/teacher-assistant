<script lang="ts">
  import { currentSemester } from '../stores/data';
  import { openSheet } from '../stores/sheets';
  import { t } from '../i18n';
  import { semName } from '../domain/labels';
  import Icon from './Icon.svelte';
  let { light = false }: { light?: boolean } = $props();
</script>

{#if $currentSemester}
  <button class="sem" class:light onclick={() => openSheet({ kind: 'semester' })} aria-label={$t('sem.switch')}>
    <Icon name="calendar" size={16} stroke={2.2} />{semName($currentSemester, $t)}
  </button>
{/if}

<style>
  .sem {
    display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 0;
    background: var(--accent-soft); color: var(--accent-strong); font-weight: 700; font-size: .82rem; white-space: nowrap;
  }
  .sem.light { background: rgba(255,255,255,.2); color: #fff; }
</style>
