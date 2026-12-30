<script lang="ts">
  import { t } from '../i18n';
  import { ICONS } from '../ui/Icon.svelte';
  import { textColorFor } from '../domain/schedule';
  import { slices, borderAt, moveBorder, totalMinutes, unwrap, MAX_MINUTES } from '../domain/lessonTimer';
  import type { LessonStage } from '../db/types';
  import { stageIcon } from './icons';
  import { minText, stageLabel } from './text';

  /**
   * The lesson as a circle, clockwise from 12 o'clock in both languages (like a clock). With `onchange`, the
   * borders between two stages can be dragged, or moved with the arrow keys.
   * `active` = index of the running stage: the finished ones are faded, and `used` (0..1) of the running one.
   */
  let { stages, onchange, active, used = 0 }: { stages: LessonStage[]; onchange?: (s: LessonStage[]) => void; active?: number; used?: number } = $props();

  const R = 94, r = 50, MID = (R + r) / 2;
  const pt = (f: number, rad: number) => { const a = f * 2 * Math.PI; return [100 + rad * Math.sin(a), 100 - rad * Math.cos(a)] as const; };
  const xy = (f: number, rad: number) => pt(f, rad).map((n) => n.toFixed(2)).join(' ');
  function wedge(a: number, b: number) {
    const big = b - a > 0.5 ? 1 : 0;
    return `M${xy(a, R)}A${R} ${R} 0 ${big} 1 ${xy(b, R)}L${xy(b, r)}A${r} ${r} 0 ${big} 0 ${xy(a, r)}Z`;
  }
  let parts = $derived(slices(stages));
  let total = $derived(totalMinutes(stages));
  let borders = $derived(onchange ? parts.slice(0, -1).map((p) => p.end) : []);

  let svg: SVGSVGElement | undefined = $state();
  let drag = $state<{ i: number; last: number; pointer: number } | null>(null);
  function fraction(e: PointerEvent) {
    const b = svg!.getBoundingClientRect();
    const a = Math.atan2(e.clientX - (b.left + b.width / 2), b.top + b.height / 2 - e.clientY) / (2 * Math.PI);
    return a < 0 ? a + 1 : a;
  }
  function down(e: PointerEvent) {
    if (drag || e.button) return;
    // Handles of short stages overlap: take the border closest to the pointer, not the one painted last.
    const f = fraction(e);
    const gap = (x: number) => { const d = Math.abs(x - f); return Math.min(d, 1 - d); };
    const i = borders.reduce((best, x, k) => (gap(x) < gap(borders[best]) ? k : best), 0);
    drag = { i, last: borders[i], pointer: e.pointerId };
    svg!.setPointerCapture(e.pointerId);
    e.preventDefault();
    (svg!.querySelectorAll('.handle')[i] as SVGGElement | undefined)?.focus({ preventScroll: true });
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointer) return;
    drag.last = unwrap(fraction(e), drag.last);
    apply(drag.i, drag.last * total);
  }
  function up(e: PointerEvent) { if (drag?.pointer === e.pointerId) drag = null; }
  function apply(i: number, at: number) { const next = moveBorder(stages, i, at); if (next !== stages) onchange?.(next); }
  function key(e: KeyboardEvent, i: number) {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (!d) return;
    e.preventDefault();
    apply(i, borderAt(stages, i) + d);
  }
</script>

{#snippet shape(color: string, a: number, b: number)}
  {#if b - a > 0.9995}<circle cx="100" cy="100" r={MID} fill="none" stroke={color} stroke-width={R - r} />
  {:else}<path d={wedge(a, b)} fill={color} />{/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<svg viewBox="0 0 200 200" bind:this={svg} class:dragging={!!drag} onpointermove={move} onpointerup={up} onpointercancel={up}>
  {#each stages as s, i (s.id)}
    {@const p = parts[i]}
    {@const c = pt((p.start + p.end) / 2, MID)}
    <g class="slice" class:past={active !== undefined && i < active} style="color:{textColorFor(s.color)}">
      {#if i === active && used > 0}
        {@const cut = p.start + (p.end - p.start) * Math.min(used, 1)}
        <g class="used">{@render shape(s.color, p.start, p.end)}</g>
        {#if p.end - cut > 0.0005}{@render shape(s.color, cut, p.end)}{/if}
      {:else}{@render shape(s.color, p.start, p.end)}{/if}
      <!-- Thin slices hide their icon. -->
      {#if p.end - p.start > 0.07}
        <g transform="translate({c[0] - 10} {c[1] - 10}) scale({20 / 24})" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">{@html ICONS[stageIcon(s.icon)]}</g>
      {/if}
    </g>
  {/each}
  {#each borders as f, i (i)}
    {@const g = pt(f, R - 9)}
    {@const a = $stageLabel(stages[i], i)}
    {@const b = $stageLabel(stages[i + 1], i + 1)}
    <g class="handle" class:on={drag?.i === i} role="slider" tabindex="0" onpointerdown={down} onkeydown={(e) => key(e, i)}
       aria-label={$t('timer.border', { a, b })} aria-valuemin={1} aria-valuemax={Math.min(MAX_MINUTES, stages[i].minutes + stages[i + 1].minutes - 1)} aria-valuenow={stages[i].minutes}
       aria-valuetext={$t('timer.borderVal', { a, n: stages[i].minutes, b, m: stages[i + 1].minutes })}>
      <circle cx={g[0]} cy={g[1]} r="18" fill="transparent" />
      <circle class="dot" cx={g[0]} cy={g[1]} r="7" />
    </g>
  {/each}
  {#if active === undefined}
    <text x="100" y="92" class="cap">{$t('timer.total')}</text>
    <text x="100" y="114" class="tot">{$minText(total)}</text>
  {/if}
</svg>

<style>
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .slice path[fill] { stroke: var(--surface); stroke-width: 1.5; }
  .past, .used { opacity: .22; }
  /* Only the handles stop the page from scrolling under a finger. */
  .handle { cursor: grab; touch-action: none; outline: none; }
  .dragging, .dragging .handle { cursor: grabbing; }
  .dot { fill: #fff; stroke: #1B1D1A; stroke-width: 2; }
  .handle.on .dot, .handle:focus-visible .dot { stroke: var(--accent); stroke-width: 4; }
  text { text-anchor: middle; fill: var(--text); }
  .cap { font-size: 10px; font-weight: 600; fill: var(--text-2); }
  .tot { font-size: 17px; font-weight: 800; }
</style>
