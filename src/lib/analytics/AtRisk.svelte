<script lang="ts">
  import { t } from '../i18n';
  import { go } from '../stores/router';
  import { BANDS, bandOf } from './bands';
  import type { RiskStudent } from './progress';

  /**
   * At-risk list (Analytics Phase 4): students under 10 in two or more assessments of the term, with all
   * their marks of the term (low ones marked). Tap a row -> the student's page. Collapsible (native details);
   * open by default, the open/closed choice is kept for the page visit. Shows 6, then "Show all".
   */
  let { list, labels, names }: {
    list: RiskStudent[];
    /** Assessment id -> short column label ("Test 1", "CA"). */
    labels: ReadonlyMap<string, string>;
    names: ReadonlyMap<string, string>;
  } = $props();

  let open = $state(true);
  let all = $state(false);
  let shown = $derived(all ? list : list.slice(0, 6));
  const sym = (m: number) => BANDS.find((b) => b.id === bandOf(m))!.symbol;
  const n2 = (x: number) => String(Math.round(x * 100) / 100);
</script>

<details class="risk card" bind:open>
  <summary>
    <span class="ttl">{$t('an.riskTitle')}</span>
    <span class="cnt ltr-num" class:zero={!list.length}>{list.length}</span>
  </summary>
  <p class="note">{$t('an.riskNote')}</p>
  {#if !list.length}
    <p class="ok">{$t('an.riskNone')}</p>
  {:else}
    <ul class="rows flip-list">
      {#each shown as r (r.studentId)}
        <li>
          <button type="button" class="row" onclick={() => go('student/' + r.studentId)}
                  aria-label={$t('an.riskAria', { name: names.get(r.studentId) ?? '', n: r.lowCount })}>
            <span class="nm flip-text"><bdi>{names.get(r.studentId) ?? ''}</bdi></span>
            <span class="lc">{$t('an.riskLow', { n: r.lowCount })}</span>
            <span class="marks">
              {#each r.marks as m (m.id)}
                {#if m.mark !== null}
                  <span class="mk" class:low={m.low}>
                    <span class="ml">{labels.get(m.id) ?? ''}</span>
                    <span class="ltr-num mv">{#if m.low}<span class="sy" aria-hidden="true">{sym(m.mark)}</span>{/if}{n2(m.mark)}</span>
                  </span>
                {/if}
              {/each}
            </span>
          </button>
        </li>
      {/each}
    </ul>
    {#if list.length > 6}
      <button type="button" class="chip-btn more" onclick={() => (all = !all)}>{all ? $t('an.riskLess') : $t('an.riskAll', { n: list.length })}</button>
    {/if}
  {/if}
</details>

<style>
  .risk { padding: 0; }
  summary { cursor: pointer; padding: 12px 14px; min-block-size: 48px; display: flex; align-items: center; gap: 8px; font-weight: 750; }
  summary:focus-visible { outline: 2px solid var(--accent); }
  .cnt { background: var(--band-low); color: #fff; border-radius: 999px; padding: 1px 9px; font-size: .78rem; font-weight: 800; }
  .cnt.zero { background: var(--surface-2); color: var(--text-2); }
  .risk[open] { padding-bottom: 10px; }
  .note { color: var(--text-2); font-size: .78rem; margin: -4px 14px 8px; }
  .ok { color: var(--text-2); font-size: .85rem; margin: 0 14px 4px; }
  .rows { list-style: none; margin: 0; padding: 0 6px; display: flex; flex-direction: column; }
  .row { inline-size: 100%; display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; align-items: center; text-align: start; border: 0; background: none; color: var(--text); font: inherit; padding: 10px 8px; border-radius: var(--r-sm); min-block-size: 48px; cursor: pointer; border-bottom: 1px solid var(--line); }
  li:last-child .row { border-bottom: 0; }
  .row:hover { background: var(--surface-2); }
  .row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .nm { font-weight: 700; overflow-wrap: anywhere; }
  .lc { font-size: .74rem; color: var(--text-2); font-weight: 650; white-space: nowrap; }
  .marks { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 4px; }
  .mk { display: inline-flex; gap: 4px; align-items: baseline; font-size: .72rem; background: var(--surface-2); border-radius: 999px; padding: 2px 8px; color: var(--text-2); }
  .mk.low { background: transparent; box-shadow: inset 0 0 0 1.5px var(--band-low); color: var(--text); }
  .mv { font-weight: 800; color: var(--text); }
  .sy { margin-inline-end: 2px; }
  .more { margin: 8px 14px 0; }
</style>
