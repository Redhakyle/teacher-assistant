<script lang="ts">
  import { t, type Key } from '../i18n';
  import { settings } from '../stores/settings';
  import { BANDS, SCALE, PASS_MARK, bandRange, type BandId } from './bands';
  import { barSegments } from './compare';
  import { progressPoints, lineRuns, colX, MIN_SEG_TEXT_PX, type ProgressCol, type ProgressPoint } from './progress';

  /**
   * Progress chart (Analytics Phase 4), hand-built HTML + SVG, no chart library. Two panels share the same
   * columns (assessments of a term, or one assessment across the terms):
   *   1. class average (/20) as a line with dots and values; 10 = pass line;
   *   2. one 100% stacked bar per column in the four band colours (weakest at the bottom).
   * Two panels on purpose: a share (0–100%) and a mark (/20) never share one axis.
   * A column with no marks is a gap (dashed box, line broken), never 0. Segments are buttons:
   * tap / Enter -> onpick(column, band). The "Exact values" table below is the text alternative.
   * RTL: columns run right to left (first assessment on the right), like the rest of the page.
   */
  let { cols, empty, onpick }: {
    cols: ProgressCol[];
    /** Text in a column without the assessment ("No Exam 1 this term"); "No marks yet" when it exists but is empty. */
    empty: (c: ProgressCol) => string;
    onpick: (p: ProgressPoint, band: BandId | 'none') => void;
  } = $props();

  let pts = $derived(progressPoints(cols));
  let rtl = $derived($settings.language === 'ar');
  let runs = $derived(lineRuns(pts.map((p) => p.avg)));
  let n = $derived(pts.length);
  const BAR_H = 200, LINE_H = 96;
  // SVG line in a 1000 x 100 box stretched to the panel; the stroke keeps 2px whatever the stretch.
  const yOf = (v: number) => 100 - (v / SCALE) * 100;
  const pathOf = (run: { i: number; v: number }[]) => run.map((p, k) => `${k ? 'L' : 'M'}${(colX(p.i, n, rtl) * 1000).toFixed(1)} ${yOf(p.v).toFixed(2)}`).join(' ');

  const def = (b: BandId) => BANDS.find((x) => x.id === b)!;
  const label = (b: BandId) => $t(`an.band.${b}` as Key);
  const n2 = (x: number | null | undefined) => (x === null || x === undefined ? '—' : String(Math.round(x * 100) / 100));
  const tip = (p: ProgressPoint, s: ReturnType<typeof barSegments>[number]) =>
    `${p.label} · ` + $t('an.sliceAria', { band: label(s.band), range: bandRange(def(s.band)), n: s.count, p: s.percent });
  let summary = $derived(pts.map((p) => `${p.label}: ${p.avg === null ? $t('an.noMarksYet') : n2(p.avg) + '/20'}`).join('; '));
</script>

<div class="pchart" style="--n:{n}">
  <div class="scroller">
    <div class="inner">
      <!-- 1. Average line. Decorative for screen readers: the same numbers are in the group label and the table. -->
      <div class="panel line" aria-hidden="true">
        <div class="axis"><span style="bottom:100%">20</span><span style="bottom:50%">10</span><span style="bottom:0%">0</span></div>
        <div class="plot" style="block-size:{LINE_H}px">
          <div class="grid" style="bottom:50%" ></div>
          <div class="grid base" style="bottom:0"></div>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
            {#each runs as r, k (k)}
              {#if r.length > 1}<path d={pathOf(r)} vector-effect="non-scaling-stroke" />{/if}
            {/each}
          </svg>
          {#each pts as p, i (p.id)}
            {#if p.avg !== null}
              <span class="dot" class:below={p.avg < PASS_MARK} style="left:{colX(i, n, rtl) * 100}%; bottom:{(p.avg / SCALE) * 100}%" title={`${p.label}: ${n2(p.avg)}/20`}></span>
              <span class="val ltr-num" style="left:{colX(i, n, rtl) * 100}%; bottom:{(p.avg / SCALE) * 100}%">{n2(p.avg)}</span>
            {/if}
          {/each}
        </div>
      </div>
      <p class="cap" aria-hidden="true">{$t('an.prLineCap')}</p>

      <!-- 2. Bars: share of graded students per band. -->
      <div class="panel" role="group" aria-label={$t('an.prChartAria', { list: summary })}>
        <div class="axis" aria-hidden="true"><span style="bottom:100%">100%</span><span style="bottom:50%">50%</span><span style="bottom:0%">0</span></div>
        <div class="plot cols" style="block-size:{BAR_H}px">
          {#each pts as p (p.id)}
            {@const segs = barSegments(p.dist)}
            <div class="slot">
              {#if segs.length}
                <div class="bar">
                  {#each segs as s (s.band)}
                    <button type="button" class="seg seg-{s.band}" style="flex:{s.width} 1 0" title={tip(p, s)} aria-label={tip(p, s)} onclick={() => onpick(p, s.band)}>
                      {#if s.width * BAR_H >= MIN_SEG_TEXT_PX}<span class="ltr-num">{s.percent}%</span>{/if}
                    </button>
                  {/each}
                </div>
              {:else}
                <div class="gap"><span>{empty(p)}</span></div>
              {/if}
            </div>
          {/each}
        </div>
      </div>
      <div class="xlabels">
        <span></span>
        <div class="cols">
          {#each pts as p (p.id)}
            <div class="xl">
              <span class="xn" dir="auto">{p.label}</span>
              {#if p.sub}<span class="xs" dir="auto">{p.sub}</span>{/if}
              {#if p.dist}<span class="xs ltr-num">{p.dist.graded}/{p.dist.total}</span>{/if}
              {#if p.dist?.notGraded.length}
                <button type="button" class="ng" onclick={() => onpick(p, 'none')}>{$t('an.notGradedBtn', { n: p.dist.notGraded.length })}</button>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    </div>
  </div>

  <details class="exact">
    <summary>{$t('an.cmpTable')}</summary>
    <div class="tablecard">
      <table>
        <thead>
          <tr>
            <th scope="col" class="cls">{$t('an.cmpWhat')}</th>
            <th scope="col">{$t('an.cmpGraded')}</th>
            <th scope="col">{$t('an.average')}</th>
            <th scope="col">{$t('an.passRate')}</th>
            {#each BANDS as b (b.id)}<th scope="col"><span class="sw" style="background:var(--band-{b.id})" aria-hidden="true">{b.symbol}</span> {label(b.id)}</th>{/each}
            <th scope="col">{$t('an.notGradedTitle')}</th>
          </tr>
        </thead>
        <tbody>
          {#each pts as p (p.id)}
            <tr>
              <th scope="row" class="cls"><bdi>{p.label}</bdi>{#if p.sub}<small><bdi>{p.sub}</bdi></small>{/if}</th>
              {#if p.dist && p.dist.graded}
                <td class="ltr-num">{p.dist.graded}/{p.dist.total}</td>
                <td class="ltr-num">{n2(p.sum?.average)}</td>
                <td class="ltr-num">{p.sum?.passRate ?? '—'}%</td>
                {#each p.dist.bands as bk (bk.band)}<td class="ltr-num">{bk.count} · {bk.percent}%</td>{/each}
                <td class="ltr-num">{p.dist.notGraded.length}</td>
              {:else}
                <td colspan={BANDS.length + 4} class="none">{empty(p)}</td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
</div>

<style>
  .pchart { display: flex; flex-direction: column; gap: 8px; }
  .scroller { overflow-x: auto; background: var(--surface); border-radius: var(--r-md); box-shadow: var(--shadow-1); padding: 18px 12px 10px; }
  /* At least 64px per column; scrolls sideways on a phone when a term has many assessments. */
  .inner { min-inline-size: calc(44px + var(--n) * 64px); display: flex; flex-direction: column; }
  .panel { display: grid; grid-template-columns: 40px 1fr; }
  .axis { position: relative; font-size: .68rem; color: var(--text-3); font-weight: 600; }
  .axis span { position: absolute; inset-inline-end: 6px; transform: translateY(50%); line-height: 1; direction: ltr; }
  .plot { position: relative; }
  .grid { position: absolute; inset-inline: 0; border-top: 1px dashed var(--line); }
  .grid.base { border-top-style: solid; }
  svg { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; overflow: visible; pointer-events: none; }
  path { fill: none; stroke: var(--text); stroke-width: 2px; stroke-linejoin: round; stroke-linecap: round; }
  /* left/right here are computed already mirrored for RTL (colX), so they are physical on purpose. */
  .dot { position: absolute; inline-size: 10px; block-size: 10px; border-radius: 50%; background: var(--surface); border: 2.5px solid var(--text); transform: translate(-50%, 50%); }
  .dot.below { border-color: var(--band-low); }
  .val { position: absolute; transform: translate(-50%, -6px); font-size: .74rem; font-weight: 800; color: var(--text); background: var(--surface); padding: 0 3px; border-radius: 4px; white-space: nowrap; }
  .cap { font-size: .72rem; color: var(--text-3); margin: 4px 0 14px; padding-inline-start: 40px; }
  .cols { display: flex; }
  .plot.cols { border-bottom: 1px solid var(--line); }
  .slot { flex: 1 1 0; min-inline-size: 0; display: flex; justify-content: center; align-items: stretch; padding-inline: 8px; }
  /* Weakest band at the bottom, strongest on top; 2px surface gaps between segments. */
  .bar { inline-size: min(100%, 64px); display: flex; flex-direction: column-reverse; gap: 2px; }
  .seg { border: 0; padding: 0; min-block-size: 3px; display: grid; place-items: center; cursor: pointer; font-weight: 800; font-size: .72rem; overflow: hidden; color: #fff; }
  .bar .seg:last-child { border-radius: 4px 4px 0 0; }
  .seg:focus-visible { outline: 3px solid var(--text); outline-offset: -3px; }
  .seg-low { background: var(--band-low); }
  .seg-weak { background: var(--band-weak); color: #1b1b1b; }
  .seg-fair { background: var(--band-fair); color: #1b1b1b; }
  .seg-strong { background: var(--band-strong); }
  @media (hover: hover) { .seg:hover { filter: brightness(1.08); } }
  .gap { inline-size: min(100%, 64px); border: 1.5px dashed var(--line); border-radius: 6px; display: grid; place-items: center; padding: 4px; }
  .gap span { font-size: .7rem; color: var(--text-3); font-weight: 650; text-align: center; overflow-wrap: anywhere; }
  .xlabels { display: grid; grid-template-columns: 40px 1fr; margin-top: 6px; }
  .xl { flex: 1 1 0; min-inline-size: 0; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1px; padding-inline: 2px; }
  .xn { font-size: .76rem; font-weight: 750; overflow-wrap: anywhere; line-height: 1.15; }
  .xs { font-size: .66rem; color: var(--text-3); overflow-wrap: anywhere; }
  .ng { border: 0; background: none; color: var(--text-2); font-size: .68rem; font-weight: 650; padding: 2px; min-block-size: 32px; text-decoration: underline dotted; cursor: pointer; }
  .exact summary { cursor: pointer; font-weight: 700; font-size: .86rem; padding: 10px 4px; min-block-size: 44px; display: flex; align-items: center; }
  .exact summary:focus-visible { outline: 2px solid var(--accent); }
  .tablecard { padding: 0; overflow-x: auto; background: var(--surface); border-radius: var(--r-md); box-shadow: var(--shadow-1); }
  table { border-collapse: collapse; inline-size: 100%; font-size: .82rem; }
  th, td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: center; white-space: nowrap; }
  thead th { font-size: .72rem; color: var(--text-2); font-weight: 700; background: var(--surface-2); }
  .cls { text-align: start; white-space: normal; min-inline-size: 110px; }
  .cls small { display: block; color: var(--text-3); font-weight: 500; font-size: .7rem; }
  .none { color: var(--text-3); }
  tbody tr:last-child > * { border-bottom: 0; }
  .sw { inline-size: 18px; block-size: 18px; border-radius: 5px; display: inline-grid; place-items: center; color: #fff; font-weight: 800; font-size: .64rem; text-shadow: 0 0 2px rgba(0,0,0,.6); vertical-align: middle; }
</style>
