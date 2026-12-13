<script lang="ts">
  import { registerSW } from 'virtual:pwa-register';
  import { t } from '../i18n';
  import { toast } from '../stores/toast';
  // Shows "A new version is ready · Update" when the service worker finds a new build.
  let need = $state(false);
  let update: ((reload?: boolean) => Promise<void>) | undefined;
  if (import.meta.env.PROD) {
    update = registerSW({
      onNeedRefresh() { need = true; },
      onOfflineReady() { toast($t('common.offlineReady')); }
    });
  }
</script>

{#if need}
  <div class="upd" role="alert">
    <span>{$t('common.update')}</span>
    <button class="btn" onclick={() => update?.(true)}>{$t('common.reload')}</button>
  </div>
{/if}

<style>
  .upd {
    position: fixed; z-index: 80; top: calc(12px + env(safe-area-inset-top)); inset-inline: 12px; margin-inline: auto; max-width: 460px;
    display: flex; align-items: center; gap: 12px; justify-content: space-between;
    background: var(--surface); border-radius: var(--r-md); padding: 8px 8px 8px 18px; padding-inline: 18px 8px; box-shadow: var(--shadow-2);
  }
</style>
