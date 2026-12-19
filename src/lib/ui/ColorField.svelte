<script lang="ts">
  import { t } from '../i18n';
  import { classes } from '../stores/data';
  import { privStudents, locked } from '../stores/private';
  import { PRESET_COLORS, isHex, textColorFor, similarColors } from '../domain/schedule';
  import Icon from './Icon.svelte';

  /**
   * Timetable color for a class or VIP (Update 6): 12 presets + custom hex, live preview chip,
   * and a non-blocking warning naming any class with the same or a very similar color.
   * `onpick` fires for every valid color chosen (the edit forms save it right away).
   */
  let { color = $bindable(), label, selfId, onpick }: { color: string; label: string; selfId?: string; onpick?: (hex: string) => void } = $props();

  // svelte-ignore state_referenced_locally
  let hexText = $state(color);
  // Follow `color` when it changes from outside (edit form loading, preset tap), never while the teacher types.
  // svelte-ignore state_referenced_locally
  let lastColor = color;
  $effect(() => { const c = color; if (c !== lastColor) { lastColor = c; if (isHex(c)) hexText = c; } });

  function pick(hex: string) {
    const h = hex.toUpperCase();
    hexText = h;
    if (h === color.toUpperCase()) return;
    color = h;
    onpick?.(h);
  }
  function typed() {
    let v = hexText.trim();
    if (v && !v.startsWith('#')) v = '#' + v;
    if (isHex(v)) pick(v);
  }
  let badHex = $derived(hexText.trim() !== '' && !isHex(hexText.trim().startsWith('#') ? hexText.trim() : '#' + hexText.trim()));
  let isPreset = $derived(PRESET_COLORS.some((p) => p === color.toUpperCase()));
  let all = $derived([...$classes.map((c) => ({ id: c.id, name: c.name, color: c.color })), ...$privStudents.map((s) => ({ id: s.id, name: $locked ? $t('class.typeVip') : s.name, color: s.color }))]);
  let similar = $derived(similarColors(color, all, selfId));
  let ink = $derived(isHex(color) ? textColorFor(color) : '#000000');
</script>

<div class="field">
  <span class="lbl" id="cf-lbl">{$t('color.title')}</span>
  <div class="swatches" role="radiogroup" aria-labelledby="cf-lbl">
    {#each PRESET_COLORS as p, i (p)}
      <button type="button" class="sw" role="radio" aria-checked={color.toUpperCase() === p} style="--c:{p}; --k:{textColorFor(p)}"
              aria-label={$t('color.preset', { n: i + 1 })} onclick={() => pick(p)}>
        {#if color.toUpperCase() === p}<Icon name="check" size={18} />{/if}
      </button>
    {/each}
  </div>
  <div class="custom">
    <label class="native" class:on={!isPreset} style="--c:{isHex(color) ? color : '#ffffff'}" title={$t('color.custom')}>
      <input type="color" value={isHex(color) ? color.toLowerCase() : '#000000'} oninput={(e) => pick((e.currentTarget as HTMLInputElement).value)} aria-label={$t('color.custom')} />
    </label>
    <label class="hex"><small>{$t('color.hex')}</small>
      <input class="input num" dir="ltr" maxlength="7" spellcheck="false" autocomplete="off" bind:value={hexText} oninput={typed} onblur={() => { if (badHex) hexText = color; }}
             aria-invalid={badHex} class:bad={badHex} placeholder="#0072B2" />
    </label>
    <span class="chip" style="background:{isHex(color) ? color : 'transparent'}; color:{ink}" aria-label={$t('color.preview')}>
      <span dir="auto">{label.trim() || $t('color.previewName')}</span>
    </span>
  </div>
  {#if badHex}<p class="err" role="alert">{$t('color.badHex')}</p>{/if}
  {#if similar.length}
    <p class="warn" role="status"><Icon name="alert" size={16} />{$t('color.similar', { names: similar.map((s) => s.name).join($t('color.sep')) })}</p>
  {/if}
</div>

<style>
  .lbl { font-weight: 650; }
  .swatches { display: grid; grid-template-columns: repeat(6, minmax(44px, 1fr)); gap: 6px; max-width: 360px; }
  .sw { aspect-ratio: 1; min-height: 44px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--text) 12%, transparent); background: var(--c); color: var(--k); display: grid; place-items: center; padding: 0; }
  .sw[aria-checked='true'] { outline: 3px solid var(--text); outline-offset: 2px; }
  .custom { display: flex; align-items: end; gap: 10px; flex-wrap: wrap; margin-top: 4px; }
  .native { width: 44px; height: 44px; border-radius: 50%; background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red); position: relative; overflow: hidden; flex: none; cursor: pointer; }
  .native.on { background: var(--c); outline: 3px solid var(--text); outline-offset: 2px; }
  .native input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
  .hex { display: flex; flex-direction: column; gap: 2px; width: 110px; }
  .hex small { font-size: .72rem; font-weight: 650; color: var(--text-2); }
  .hex .input { padding-inline: 8px; min-width: 0; }
  .input.bad { border-color: var(--danger); }
  .chip { display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px; border-radius: 999px; font-weight: 700; max-width: 100%; border: 1px solid color-mix(in srgb, var(--text) 15%, transparent); }
  .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .err { color: var(--danger); font-size: .82rem; font-weight: 650; }
  .warn { display: flex; gap: 6px; align-items: flex-start; color: var(--text); background: color-mix(in srgb, var(--warning) 16%, transparent); border: 1px solid color-mix(in srgb, var(--warning) 45%, transparent); padding: 8px 10px; border-radius: var(--r-md); font-size: .85rem; margin: 2px 0 0; }
</style>
