<script lang="ts">
  import { t, type Key } from '../i18n';
  import { BANDS, bandRange, type BandId } from './bands';
  import { barSegments, showSegmentText, type CompareRow } from './compare';

  /**
   * One class in the compare view: its label + numbers, then one horizontal 100% stacked bar in the four
   * band colours. Segments run from the inline start (left in English, right in Arabic). A segment too
   * narrow for its "%" keeps it in the tooltip (hover), its accessible name, the tap-through list and the table.
   * Narrow (phone): label above the bar, full width. List 620px+ wide: label beside the bar.
   * `empty` = text shown in a grey bar when nobody is graded (no marks / no such assessment / private).
   */
  let { row, sub = '', empty, onpick }: {
    row: CompareRow; sub?: string; empty: string; onpick?: (band: BandId | 'none') => void;
  } = $props();

  let barPx = $state(0);
  let segs = $derived(barSegments(row.dist));
  let notGraded = $derived(row.dist ? row.dist.notGraded.length : 0);
  const def = (b: BandId) => BANDS.find((x) => x.id === b)!;
  const n2 = (x: number | null | undefined) => (x === null || x === undefined ? '—' : String(Math.round(x * 100) / 100));
  const tip = (s: (typeof segs)[number]) =>
    $t('an.sliceAria', { band: $t(`an.band.${s.band}` as Key), range: bandRange(def(s.band)), n: s.count, p: s.percent });
</script>

<li class="crow">
  <div class="lab">
    <span class="nm"><bdi>{row.name}</bdi></span>
    {#if sub}<span class="sub"><bdi>{sub}</bdi></span>{/if}
    <span class="stats">
      <span><b class="ltr-num">{row.sum?.graded ?? 0}/{row.total}</b> {$t('an.gradedShort')}</span>
      <span>{$t('an.average')} <b class="ltr-num">{n2(row.sum?.average)}</b></span>
      <span>{$t('an.passRate')} <b class="ltr-num">{row.sum?.passRate === null || row.sum?.passRate === undefined ? '—' : row.sum.passRate + '%'}</b></span>
    </span>
  </div>
  <div class="barbox">
    <div class="bar" bind:clientWidth={barPx}>
      {#if !segs.length}
        <span class="none">{empty}</span>
      {:else}
        {#each segs as s (s.band)}
          <button type="button" class="seg seg-{s.band}" style="flex:{s.width} 1 0"
                  title={tip(s)} aria-label={tip(s)} onclick={() => onpick?.(s.band)}>
            {#if showSegmentText(s.width, barPx)}
              <span class="ltr-num">{#if s.width * barPx >= 64}<span class="sym" aria-hidden="true">{def(s.band).symbol}</span>{/if}{s.percent}%</span>
            {/if}
          </button>
        {/each}
      {/if}
    </div>
    {#if notGraded}
      <button type="button" class="ng" onclick={() => onpick?.('none')}>{$t('an.notGradedBtn', { n: notGraded })}</button>
    {/if}
  </div>
</li>

<style>
  .crow { display: grid; gap: 6px; padding: 10px 12px; background: var(--surface); border-radius: var(--r-md); box-shadow: var(--shadow-1); }
  /* Label beside the bar once the list itself is wide enough (container: Compare.svelte `.list`). */
  @container cmp (min-width: 620px) { .crow { grid-template-columns: minmax(180px, 260px) 1fr; gap: 14px; align-items: center; } }
  .lab { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .nm { font-weight: 750; overflow-wrap: anywhere; }
  .sub { font-size: .74rem; color: var(--text-3); overflow-wrap: anywhere; }
  .stats { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: .78rem; color: var(--text-2); }
  .stats b { color: var(--text); font-weight: 750; }
  .barbox { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  /* The bar follows the page direction: segments start at the right in Arabic. */
  .bar { display: flex; block-size: 34px; border-radius: 10px; overflow: hidden; background: var(--surface-2); gap: 2px; }
  .seg { border: 0; padding: 0; min-inline-size: 3px; display: grid; place-items: center; cursor: pointer;
         font-weight: 800; font-size: .78rem; white-space: nowrap; overflow: hidden; color: #fff; }
  .seg:focus-visible { outline: 3px solid var(--text); outline-offset: -3px; }
  .seg-low { background: var(--band-low); }
  .seg-weak { background: var(--band-weak); color: #1b1b1b; }
  .seg-fair { background: var(--band-fair); color: #1b1b1b; }
  .seg-strong { background: var(--band-strong); }
  @media (hover: hover) { .seg:hover { filter: brightness(1.08); } }
  .sym { margin-inline-end: 3px; }
  .none { margin: auto; font-size: .8rem; color: var(--text-3); font-weight: 650; padding-inline: 8px; text-align: center; }
  .ng { align-self: flex-start; border: 0; background: none; color: var(--text-2); font-size: .76rem; font-weight: 650; padding: 4px 2px; min-height: 32px; text-decoration: underline dotted; cursor: pointer; }
</style>
