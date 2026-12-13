<script lang="ts">
  import Sheet from './Sheet.svelte';
  import { confirmReq } from '../stores/confirm';
  import { t } from '../i18n';
  function done(v: boolean) { $confirmReq?.resolve(v); confirmReq.set(null); }
</script>

{#if $confirmReq}
  <Sheet z={64} open={true} title={$confirmReq.title} onclose={() => done(false)}>
    {#if $confirmReq.text}<p class="txt">{$confirmReq.text}</p>{/if}
    <div class="row">
      <button class="btn ghost" onclick={() => done(false)}>{$t('common.cancel')}</button>
      <button class="btn" class:danger={$confirmReq.danger} onclick={() => done(true)}>{$confirmReq.ok}</button>
    </div>
  </Sheet>
{/if}

<style>
  .txt { color: var(--text-2); margin-bottom: 18px; }
  .row { display: flex; gap: 10px; }
  .row .btn { flex: 1; }
  .danger { background: var(--danger); color: var(--on-strong); }
</style>
