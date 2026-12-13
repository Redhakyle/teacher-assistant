<script lang="ts">
  import { online } from '../stores/online';
  import { syncStatus } from '../stores/sync';
  import { go } from '../stores/router';
  import { t } from '../i18n';
  import Icon, { type IconName } from './Icon.svelte';
  // Not signed in: "On this device" / "Offline". Signed in: Synced, Syncing, Offline with N changes waiting, or a problem.
  let s = $derived($syncStatus);
  let icon: IconName = $derived(s.phase === 'local' ? ($online ? 'cloud' : 'cloudOff') : s.phase === 'synced' ? 'cloudCheck' : s.phase === 'syncing' ? 'sync' : s.phase === 'offline' ? 'cloudOff' : 'alert');
  let text = $derived(
    s.phase === 'local' ? ($online ? $t('common.online') : $t('common.offline'))
    : s.phase === 'synced' ? $t('sync.synced')
    : s.phase === 'syncing' ? $t('sync.syncing')
    : s.phase === 'offline' ? (s.pending ? $t('sync.offlineWaiting', { n: s.pending }) : $t('common.offline'))
    : $t('sync.problem'));
</script>

<button class="chip" class:off={s.phase === 'offline' || (s.phase === 'local' && !$online)} class:err={s.phase === 'error'}
  onclick={() => go('settings?s=account')} title={$t('sync.title')}>
  <span class="ic" class:spin={s.phase === 'syncing'}><Icon name={icon} size={16} stroke={2.2} /></span>
  <span role="status" aria-live="polite">{text}</span>
</button>

<style>
  .chip {
    display: inline-flex; align-items: center; gap: 6px; font-size: .78rem; font-weight: 650; border: 0; font-family: inherit;
    padding: 6px 10px; border-radius: 999px; background: rgba(255,255,255,.2); color: inherit; white-space: nowrap; cursor: pointer;
  }
  .chip.off { background: rgba(0,0,0,.28); }
  .chip.err { background: rgba(180, 40, 30, .55); color: #fff; }
  .ic { display: inline-grid; }
  .spin { animation: spin 1.2s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>
