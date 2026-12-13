<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../i18n';
  // Numeric PIN entry (4 to 6 digits). Calls onsubmit with the digits; the caller says whether it was right.
  let { title, hint = '', error = '', attempt = 0, onsubmit, minLen = 4 }: { title: string; hint?: string; error?: string; attempt?: number; onsubmit: (pin: string) => void; minLen?: number } = $props();
  let pin = $state('');
  let shake = $state(false);
  $effect(() => { void attempt; if (error) { shake = true; pin = ''; setTimeout(() => (shake = false), 400); } });
  function key(k: string) {
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'ok') { if (pin.length >= minLen) { onsubmit(pin); pin = ''; } }
    else if (pin.length < 6) pin += k;
  }
  function onKey(e: KeyboardEvent) {
    if (/^\d$/.test(e.key)) key(e.key);
    else if (e.key === 'Backspace') key('del');
    else if (e.key === 'Enter') key('ok');
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={onKey} />
<div class="pin">
  <h2>{title}</h2>
  {#if hint}<p class="hint">{hint}</p>{/if}
  <div class="dots" class:shake aria-label={$t('pin.entered', { n: pin.length })} role="status">
    {#each Array(6) as _, i (i)}<span class:on={i < pin.length} class:opt={i >= 4}></span>{/each}
  </div>
  <p class="err" aria-live="assertive">{error}</p>
  <div class="pad" dir="ltr">
    {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'] as k (k)}
      <button class="k" class:ok={k === 'ok'} disabled={k === 'ok' && pin.length < minLen} onclick={() => key(k)}
        aria-label={k === 'del' ? $t('grades.delete') : k === 'ok' ? $t('pin.ok') : k}>
        {#if k === 'del'}<span class="bs" aria-hidden="true">⌫</span>{:else if k === 'ok'}<Icon name="check" size={24} />{:else}{k}{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .pin { display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 320px; margin-inline: auto; }
  h2 { font-size: 1.15rem; text-align: center; }
  .hint { color: var(--text-2); font-size: .86rem; text-align: center; }
  .dots { display: flex; gap: 12px; margin: 8px 0 0; }
  .dots span { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--accent); }
  .dots span.opt:not(.on) { border-style: dashed; opacity: .5; }
  .dots span.on { background: var(--accent); }
  .shake { animation: sh .35s; }
  @keyframes sh { 25% { transform: translateX(-8px); } 75% { transform: translateX(8px); } }
  .err { color: var(--danger); min-height: 1.3em; font-size: .88rem; font-weight: 650; }
  .pad { display: grid; grid-template-columns: repeat(3, 72px); gap: 10px; }
  .k { height: 64px; border-radius: 50%; border: 0; background: var(--surface-2); font-size: 1.5rem; font-weight: 700; display: grid; place-items: center; color: var(--text); }
  .bs { font-size: 1.4rem; }
  .k.ok { background: var(--accent); color: var(--on-accent, #fff); }
  .k:disabled { opacity: .35; }
  .k:active { transform: scale(.94); }
</style>
