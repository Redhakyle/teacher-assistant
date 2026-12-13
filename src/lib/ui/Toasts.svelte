<script lang="ts">
  import { fly } from 'svelte/transition';
  import { toasts, dismiss } from '../stores/toast';
  import { sheetsOpen } from '../stores/sheets';
</script>

<div class="wrap" class:top={$sheetsOpen > 0} role="status" aria-live="polite">
  {#each $toasts as tst (tst.id)}
    <div class="toast" transition:fly={{ y: $sheetsOpen > 0 ? -24 : 24, duration: 200 }}>
      <span>{tst.text}</span>
      {#each tst.actions as a (a.label)}
        <button onclick={() => { a.run(); dismiss(tst.id); }}>{a.label}</button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .wrap {
    position: fixed; z-index: 70; inset-inline: 12px; bottom: calc(var(--nav-h) + 30px + env(safe-area-inset-bottom));
    display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none;
  }
  .wrap.top { bottom: auto; top: calc(12px + env(safe-area-inset-top)); z-index: 90; }
  .toast {
    pointer-events: auto; display: flex; align-items: center; gap: 14px; max-width: 520px; width: 100%;
    background: var(--hero); color: var(--on-hero); border-radius: 18px; padding: 6px 6px 6px 18px;
    padding-inline: 18px 6px; gap: 6px; box-shadow: var(--shadow-2); font-size: .95rem; min-height: 52px;
  }
  .toast span { flex: 1; }
  button { min-height: 44px; padding: 0 16px; border-radius: 12px; border: 0; background: rgba(255,255,255,.14); color: #fff; font-weight: 700; }
  @media (min-width: 900px) { .wrap:not(.top) { bottom: 24px; } .wrap { inset-inline-start: calc(var(--sidebar-w) + 12px); } }
</style>
