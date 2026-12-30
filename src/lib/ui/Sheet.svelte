<script module lang="ts">
  /** Open sheets, the newest last. Escape closes only that one (a sheet can open another above it). */
  const stack: symbol[] = [];
  let escUsed: KeyboardEvent | undefined; // every open sheet hears the same key press
</script>

<script lang="ts">
  import { sheetsOpen } from '../stores/sheets';
  import type { Snippet } from 'svelte';
  import { fly, fade } from 'svelte/transition';
  import { t } from '../i18n';
  import Icon from './Icon.svelte';
  // Bottom sheet on phones, centered dialog on wide screens.
  let { open = $bindable(false), title, children, onclose, z = 60 }: { open: boolean; title: string; children: Snippet; onclose?: () => void; z?: number } = $props();
  function close() { open = false; onclose?.(); }
  let panel: HTMLDivElement | undefined = $state();
  $effect(() => { if (open) queueMicrotask(() => panel?.focus()); });
  const me = Symbol();
  $effect(() => { if (!open) return; stack.push(me); return () => { stack.splice(stack.indexOf(me), 1); }; });
  $effect(() => { if (!open) return; sheetsOpen.update((n) => n + 1); return () => sheetsOpen.update((n) => n - 1); });
  function onkey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || escUsed === e || stack[stack.length - 1] !== me) return;
    escUsed = e;
    close();
  }
  // On-screen keyboard (Android resizes only the visual viewport): lift the sheet above it and keep the
  // focused field in view, so the fields and Save stay reachable while typing.
  let kb = $state(0);
  $effect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!open || !vv) return;
    const fit = () => { kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); };
    const focus = (e: FocusEvent) => setTimeout(() => (e.target as HTMLElement)?.scrollIntoView?.({ block: 'nearest' }), 300);
    fit();
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    panel?.addEventListener('focusin', focus);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); panel?.removeEventListener('focusin', focus); kb = 0; };
  });
</script>

<svelte:window onkeydown={open ? onkey : undefined} />
{#if open}
  <div class="scrim" style="z-index:{z}" transition:fade={{ duration: 150 }} onclick={close} aria-hidden="true"></div>
  <div class="sheet" style="z-index:{z + 1}; --kb:{kb}px" role="dialog" aria-modal="true" aria-label={title} tabindex="-1" bind:this={panel}
       transition:fly={{ y: 320, duration: 240 }}>
    <div class="grab" aria-hidden="true"></div>
    <header>
      <h2>{title}</h2>
      <button class="x" onclick={close} aria-label={$t('common.close')}><Icon name="close" /></button>
    </header>
    {@render children()}
  </div>
{/if}

<style>
  .scrim { position: fixed; inset: 0; background: rgba(10, 12, 10, .38); z-index: 60; backdrop-filter: blur(2px); }
  .sheet {
    position: fixed; inset-inline: 0; bottom: var(--kb, 0px); z-index: 61; outline: none;
    background: var(--surface); border-radius: var(--r-xl) var(--r-xl) 0 0;
    padding: 8px 18px calc(22px + env(safe-area-inset-bottom)); max-height: calc(88dvh - var(--kb, 0px)); overflow: auto;
    box-shadow: var(--shadow-2);
  }
  .grab { width: 42px; height: 5px; border-radius: 9px; background: var(--line); margin: 4px auto 6px; }
  header { display: flex; align-items: center; justify-content: space-between; margin: 4px 0 12px; }
  .x { width: var(--tap); height: var(--tap); border: 0; border-radius: 50%; background: var(--surface-2); display: grid; place-items: center; }
  @media (min-width: 900px) {
    .sheet { inset: auto; left: 50%; top: 50%; bottom: auto; transform: translate(-50%, -50%); width: min(520px, 92vw); border-radius: var(--r-xl); }
    .grab { display: none; }
  }
</style>
