<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Key } from '../i18n';
  import { BANDS, bandRange, type BandId } from './bands';
  import type { Distribution } from './analytics';
  import { donutArcs, abovePercent } from './donut';

  /**
   * One assessment as a ring chart (hand-built SVG, no chart library): the four mark bands with their
   * percentage and student count, graded count + "above average" share in the hole, a legend, and
   * "N not graded". Tapping a slice or a legend row calls `onpick(band)`; the not-graded line calls
   * `onpick('none')`. The legend rows are the keyboard / screen-reader controls (the SVG is decorative).
   * RTL: the ring runs counter-clockwise from the top (mirrored), text stays in HTML so it reads right.
   */
  let { title, sub = '', dist, onpick }:
    { title: string; sub?: string; dist: Distribution; onpick: (band: BandId | 'none') => void } = $props();

  const R = 46, SW = 18, C = 2 * Math.PI * R;
  // Small gap between slices (in ring units), only when there is more than one slice.
  const GAP = 1.6;

  let arcs = $derived(donutArcs(dist));
  let above = $derived(abovePercent(dist));
  let byBand = $derived(new Map(dist.bands.map((b) => [b.band, b])));

  // First draw: slices grow from the top. `drawn` flips one frame after mount; the CSS transition does the
  // rest and is turned off again after it ran, so later data changes just redraw. Reduced motion: no sweep.
  let drawn = $state(false);
  let animating = $state(true);
  onMount(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { drawn = true; animating = false; return; }
    const raf = requestAnimationFrame(() => (drawn = true));
    const tm = setTimeout(() => (animating = false), 900);
    return () => { cancelAnimationFrame(raf); clearTimeout(tm); };
  });

  function dash(len: number) {
    const g = arcs.length > 1 ? GAP : 0;
    const l = Math.max(0.01, len * C - g);
    return drawn ? `${l} ${C}` : `0 ${C}`;
  }
  const offset = (start: number) => -(start * C + (arcs.length > 1 ? GAP / 2 : 0));

  const label = (b: BandId) => $t(`an.band.${b}` as Key);
  function onSvgClick(e: MouseEvent) {
    const b = (e.target as Element).getAttribute?.('data-band') as BandId | null;
    if (b) onpick(b);
  }
</script>

<article class="donut card" aria-label={$t('an.chartAria', { title, g: dist.graded, p: above ?? 0 })}>
  <header>
    <h3 dir="auto">{title}</h3>
    {#if sub}<p class="sub" dir="auto">{sub}</p>{/if}
  </header>

  <div class="ringbox" class:empty={!dist.graded}>
    <!-- Decorative: the legend below holds the same data as buttons (keyboard + screen readers). -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <svg viewBox="0 0 120 120" class="ring" class:anim={animating} aria-hidden="true" onclick={onSvgClick}>
      <circle class="track" cx="60" cy="60" r={R} stroke-width={SW} />
      {#each arcs as a (a.band)}
        <circle class="arc" data-band={a.band} cx="60" cy="60" r={R} stroke-width={SW}
                style="stroke:var(--band-{a.band})" stroke-dasharray={dash(a.len)} stroke-dashoffset={offset(a.start)} />
      {/each}
    </svg>
    <div class="hole">
      {#if dist.graded}
        <span class="n ltr-num">{dist.graded}</span>
        <span class="k">{$t('an.gradedShort')}</span>
        <span class="ab">{$t('an.aboveShort', { p: above ?? 0 })}</span>
      {:else}
        <span class="n">—</span>
      {/if}
    </div>
  </div>

  {#if dist.graded}
    <ul class="legend">
      {#each BANDS as b (b.id)}
        {@const bk = byBand.get(b.id)!}
        <li>
          <button type="button" class="row" class:zero={!bk.count} onclick={() => onpick(b.id)}
                  aria-label={$t('an.sliceAria', { band: label(b.id), range: bandRange(b), n: bk.count, p: bk.percent })}>
            <span class="sw" style="background:var(--band-{b.id})" aria-hidden="true">{b.symbol}</span>
            <span class="lb">{label(b.id)}</span>
            <span class="pc ltr-num">{bk.percent}%</span>
            <span class="ct ltr-num">{bk.count}</span>
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="none">{$t('an.noMarksYet')}</p>
  {/if}
  {#if dist.notGraded.length}
    <button type="button" class="ng" onclick={() => onpick('none')}>{$t('an.notGradedBtn', { n: dist.notGraded.length })}</button>
  {/if}
</article>

<style>
  .donut { display: flex; flex-direction: column; gap: 8px; padding: 12px; min-width: 0; }
  header { min-width: 0; }
  h3 { font-size: .92rem; font-weight: 750; line-height: 1.2; overflow-wrap: anywhere; }
  .sub { color: var(--text-3); font-size: .74rem; margin-top: 2px; }
  .ringbox { position: relative; inline-size: min(100%, 150px); margin-inline: auto; aspect-ratio: 1; }
  .ring { inline-size: 100%; block-size: 100%; display: block; transform: rotate(-90deg); overflow: visible; }
  /* RTL: mirror so the first band starts at the top and runs counter-clockwise. */
  :global([dir='rtl']) .ring { transform: rotate(-90deg) scaleY(-1); }
  circle { fill: none; }
  .track { stroke: var(--surface-2); }
  .arc { cursor: pointer; transition: stroke-width 150ms var(--ease); }
  .ring.anim .arc { transition: stroke-dasharray 650ms var(--ease), stroke-dashoffset 650ms var(--ease); }
  @media (hover: hover) { .arc:hover { stroke-width: 22px; } }
  .hole { position: absolute; inset: 22%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; pointer-events: none; line-height: 1.1; }
  .n { font-size: 1.45rem; font-weight: 800; color: var(--text); }
  .k { font-size: .66rem; color: var(--text-2); font-weight: 650; }
  .ab { font-size: .66rem; color: var(--text); font-weight: 700; margin-top: 3px; }
  .empty .n { color: var(--text-3); }
  .legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .row {
    inline-size: 100%; min-block-size: 44px; display: grid; grid-template-columns: auto 1fr auto auto; align-items: center; gap: 8px;
    border: 0; background: transparent; border-radius: var(--r-sm); padding-inline: 6px; color: var(--text); text-align: start; font: inherit;
  }
  .row:hover { background: var(--surface-2); }
  .row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .row.zero { color: var(--text-3); }
  .sw { inline-size: 22px; block-size: 22px; border-radius: 7px; display: grid; place-items: center; color: #fff; font-weight: 800; font-size: .72rem; text-shadow: 0 0 2px rgba(0, 0, 0, .6); }
  .zero .sw { opacity: .45; }
  .lb { font-size: .8rem; font-weight: 650; min-width: 0; overflow-wrap: anywhere; line-height: 1.15; }
  .pc { font-size: .85rem; font-weight: 800; }
  /* Student count as a small pill (no separator glyph: it would land on the wrong side in RTL). */
  .ct { font-size: .72rem; font-weight: 700; color: var(--text-2); background: var(--surface-2); border-radius: 999px; padding: 1px 7px; min-inline-size: 2.4ch; text-align: center; }
  .none { color: var(--text-2); font-size: .82rem; text-align: center; }
  .ng { align-self: flex-start; border: 0; background: var(--surface-2); color: var(--text-2); border-radius: 999px; padding: 6px 12px; min-block-size: 36px; font-size: .78rem; font-weight: 650; }
  .ng:focus-visible { outline: 2px solid var(--accent); }
  @media (max-width: 420px) {
    .donut { padding: 10px 8px; }
    .row { gap: 5px; padding-inline: 4px; }
    .lb { font-size: .74rem; }
  }
</style>
