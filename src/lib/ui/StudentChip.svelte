<script lang="ts">
  import type { Snippet } from 'svelte';
  import Avatar from './Avatar.svelte';
  import { display } from '../stores/display';

  // One student = avatar (photo or initials, from Avatar) + FULL name. The name is never cut with "…":
  // it wraps (also long Arabic names). Honors the per-device "Show student avatars" switch.
  // stack: avatar above the name (seating chart). after: inline next to the name. children: lines under it.
  let { name, photo, size = 40, stack = false, after, children }:
    { name: string; photo?: string; size?: number; stack?: boolean; after?: Snippet; children?: Snippet } = $props();
</script>

<span class="sc" class:stack class:noav={!$display.showAvatars}>
  {#if $display.showAvatars}<Avatar {name} {photo} {size} />{/if}
  <span class="body">
    {#if after}
      <span class="line"><span class="nm" dir="auto">{name}</span>{@render after()}</span>
    {:else}
      <span class="nm" dir="auto">{name}</span>
    {/if}
    {@render children?.()}
  </span>
</span>

<style>
  .sc { display: flex; align-items: center; gap: var(--chip-gap, 10px); min-width: 0; flex: 1; text-align: start; }
  .body { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
  .line { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .line > :global(*) { flex: none; }
  .line > .nm { flex: 0 1 auto; }
  .nm {
    font-size: var(--chip-name-size, .9rem); font-weight: var(--chip-name-weight, 650); line-height: 1.18;
    overflow-wrap: break-word; word-break: normal; hyphens: manual; min-width: 0; color: inherit;
  }
  /* In a list, keep the name on the avatar's side even when the name's own direction differs (Latin name, Arabic UI, or flipped). */
  :global(.flip-list) .nm { text-align: var(--list-start); }
  .stack { flex-direction: column; justify-content: center; gap: 2px; text-align: center; }
  .stack .body { align-items: center; flex: none; width: 100%; }
  .stack .nm { line-height: 1.1; max-width: 100%; }
</style>
