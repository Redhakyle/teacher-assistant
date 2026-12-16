<script lang="ts" generics="T">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  // Window-scrolling virtual list with fixed row height: only visible rows (+ overscan) are in the DOM,
  // so 45 or 450 students scroll equally smoothly.
  let { items, rowHeight = 68, overscan = 8, key, row, label }:
    { items: T[]; rowHeight?: number; overscan?: number; key: (it: T) => string; row: Snippet<[T, number]>; label: string } = $props();

  let el: HTMLDivElement | undefined = $state();
  let start = $state(0);
  let end = $state(40);
  let raf = 0;

  function measure() {
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const first = Math.floor(Math.max(0, -top) / rowHeight);
    const count = Math.ceil(innerHeight / rowHeight) + 1;
    start = Math.max(0, first - overscan);
    end = Math.min(items.length, first + count + overscan);
  }
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
  $effect(() => { void items.length; measure(); });
  onMount(() => () => cancelAnimationFrame(raf));
  let visible = $derived(items.slice(start, end));
</script>

<svelte:window onscroll={schedule} onresize={schedule} />
<div class="vl flip-list" role="list" aria-label={label} bind:this={el} style="height:{items.length * rowHeight}px">
  {#each visible as it, i (key(it))}
    <div class="vr" role="listitem" style="transform:translateY({(start + i) * rowHeight}px);height:{rowHeight}px">
      {@render row(it, start + i)}
    </div>
  {/each}
</div>

<style>
  .vl { position: relative; contain: strict; content-visibility: auto; }
  .vr { position: absolute; top: 0; inset-inline: 0; will-change: transform; }
</style>
