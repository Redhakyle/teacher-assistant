<script lang="ts">
  import { initials } from '../domain/names';
  let { name, photo, size = 44 }: { name: string; photo?: string; size?: number } = $props();
  const tones = ['mint', 'blue', 'lilac', 'pink', 'yellow', 'orange', 'teal'];
  let tone = $derived(tones[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % tones.length]);
</script>

{#if photo}
  <img class="av" src={photo} alt="" width={size} height={size} style="--s:{size}px" />
{:else}
  <span class="av" aria-hidden="true" style="--s:{size}px; --tile:var(--{tone}); --ink:var(--{tone}-ink)">{initials(name)}</span>
{/if}

<style>
  .av { width: var(--s); height: var(--s); border-radius: 50%; flex: none; object-fit: cover; }
  span.av { display: grid; place-items: center; background: var(--tile); color: var(--ink); font-weight: 750; font-size: calc(var(--s) * .36); }
</style>
