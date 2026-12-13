<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import { t, type Key } from '../i18n';
  import type { Category } from '../db/types';

  // Reason is never mandatory. Quick chips fill the field; the teacher can type anything.
  let { category, value, name, initial = '', onsave, onclose }:
    { category: Category; value: number; name: string; initial?: string; onsave: (reason: string) => void; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  let reason = $state(initial);
  const n = [1, 2, 3, 4];
  let chips = $derived(n.map((i) => $t(`reason.${category}.${value > 0 ? 'p' : 'm'}${i}` as Key)));
</script>

<Sheet z={66} open={true} title={$t('reason.title', { name })} {onclose}>
  <form class="form" onsubmit={(e) => { e.preventDefault(); onsave(reason); }}>
    <div class="chips">
      {#each chips as c (c)}<button type="button" class="chip-btn" class:on={reason === c} onclick={() => (reason = c)}>{c}</button>{/each}
    </div>
    <input class="input" dir="auto" bind:value={reason} maxlength="120" placeholder={$t('reason.ph')} aria-label={$t('reason.ph')} />
    <div class="form-actions">
      <button type="button" class="btn ghost" onclick={onclose}>{$t('common.cancel')}</button>
      <button class="btn" type="submit">{$t('common.save')}</button>
    </div>
  </form>
</Sheet>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip-btn { box-shadow: none; background: var(--surface-2); }
  .chip-btn.on { background: var(--accent); color: var(--on-accent); }
</style>
