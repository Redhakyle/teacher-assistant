<script lang="ts" generics="T extends string">
  // Rounded segmented control (Days | Weeks | Months style).
  let { options, value = $bindable(), label, onchange }:
    { options: { value: T; label: string }[]; value: T; label: string; onchange?: (v: T) => void } = $props();
</script>

<div class="seg" role="radiogroup" aria-label={label}>
  {#each options as o (o.value)}
    <button
      type="button" role="radio" aria-checked={value === o.value} class:on={value === o.value}
      onclick={() => { value = o.value; onchange?.(o.value); }}
    >{o.label}</button>
  {/each}
</div>

<style>
  .seg { display: flex; gap: 4px; padding: 4px; background: var(--surface-2); border-radius: 999px; }
  button {
    flex: 1; min-height: 44px; border: 0; border-radius: 999px; background: transparent;
    color: var(--text-2); font-weight: 600; font-size: .93rem; padding: 0 12px;
    transition: background var(--dur) var(--ease), color var(--dur) var(--ease), box-shadow var(--dur);
  }
  button.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow-1); }
  :global([data-theme='dark']) button.on { background: var(--hero-2); }
</style>
