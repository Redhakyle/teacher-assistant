<script lang="ts">
  import { t, fmt, type Key } from '../i18n';
  import { classes, groups, students, listStudents, live } from '../stores/data';
  import { settings } from '../stores/settings';
  import type { Semester } from '../db/types';
  import { BANDS, bandRange, type BandId } from './bands';
  import { createClassSelectors, type Assessment, type TermData } from './analytics';
  import { keyAssessments, compareKeys, pickKey, compareRows, sortCompare, COMPARE_SORTS, type CompareEntry, type CompareRow, type CompareSort } from './compare';
  import { loadManyTermData } from './load';
  import type { ListSort } from './donut';
  import CompareBar from './CompareBar.svelte';
  import BandSheet from './BandSheet.svelte';
  import PrivateCompareChips from './PrivateCompareChips.svelte';
  import Segmented from '../ui/Segmented.svelte';

  /**
   * Compare view of the analytics page (Phase 3): 2+ classes / sub-groups / private students, one term,
   * one assessment (matched across classes by key: Test 1, Test 2, Exam 1, CA total, a CA component).
   * One 100% stacked bar per class, then a table with the exact numbers. Tap a segment -> BandSheet.
   * Display only (reads local data, writes nothing). Choices are bound to the page, which keeps them on
   * this device (`ta.analytics.v1`).
   */
  let { sem, cmp = $bindable(), cmpKey = $bindable(), cmpSort = $bindable() }: {
    sem: Semester | undefined; cmp: string[]; cmpKey: string; cmpSort: CompareSort;
  } = $props();

  let privList = $state<{ id: string; name: string }[]>([]);
  let privLocked = $state(false);

  // Remembered ids that still exist (a deleted class/group or a locked private student drops out quietly).
  let valid = $derived(cmp.filter((id) => {
    const k = id.slice(0, 1), x = id.slice(2);
    if (k === 'c') return $classes.some((c) => c.id === x);
    if (k === 'g') return $groups.some((g) => g.id === x && $classes.some((c) => c.id === g.classId));
    return privList.some((p) => p.id === id);
  }));
  let selected = $derived(new Set(valid));
  function toggle(id: string) { cmp = selected.has(id) ? valid.filter((x) => x !== id) : [...valid, id]; }
  const selectAllClasses = () => { cmp = [...new Set([...valid, ...$classes.map((c) => 'c:' + c.id)])]; };
  const clearAll = () => { cmp = []; };

  // Term data for every class involved (a sub-group reads its class's data), one live query.
  let classIds = $derived([...new Set(valid.map((id) => id[0] === 'c' ? id.slice(2) : id[0] === 'g' ? $groups.find((g) => g.id === id.slice(2))?.classId ?? '' : '').filter(Boolean))].sort().join(','));
  const NONE = new Map<string, TermData>();
  let data = $derived.by(() => { const ids = classIds ? classIds.split(',') : [], s = sem?.id ?? ''; return live(() => loadManyTermData(ids, s), NONE); });
  // The placeholder is still there until the first read answers: show "Loading…" instead of empty bars.
  let loading = $derived($data === NONE && !!classIds && !!sem);
  const EMPTY: TermData = { items: [], entries: [], events: [], records: [], bases: [] };

  // One selector set per entry, so each class recomputes only when its own data changes.
  const selectors = new Map<string, ReturnType<typeof createClassSelectors>>();
  const selFor = (id: string) => selectors.get(id) ?? selectors.set(id, createClassSelectors()).get(id)!;

  type Built = { id: string; name: string; total: number; priv: boolean; map: Map<string, Assessment> };
  let built = $derived.by((): Built[] => valid.map((id) => {
    const k = id[0], x = id.slice(2);
    if (k === 'p') return { id, name: privList.find((p) => p.id === id)?.name ?? '', total: 1, priv: true, map: new Map() };
    const g = k === 'g' ? $groups.find((gr) => gr.id === x) : undefined;
    const classId = g ? g.classId : x;
    const cls = $classes.find((c) => c.id === classId);
    const roster = $students.filter((s) => s.classId === classId && s.active && (!g || s.groupId === g.id));
    const td = $data.get(classId) ?? EMPTY, s = selFor(id);
    const map = keyAssessments(s.assessments(roster, td, $settings), s.caDetails(roster, td, $settings));
    return { id, name: g ? $t('an.groupOpt', { cls: cls?.name ?? '', group: g.name }) : cls?.name ?? '', total: roster.length, priv: false, map };
  }));

  let keys = $derived(compareKeys(built.filter((b) => !b.priv).map((b) => b.map)));
  let key = $derived(pickKey(cmpKey, keys));
  let rows = $derived(sortCompare(compareRows(built.map((b): CompareEntry & { priv: boolean } => ({ id: b.id, name: b.name, total: b.total, priv: b.priv, a: b.map.get(key) ?? null }))), cmpSort, $settings.language));

  const KIND_KEY = { test: 'grades.test', exam: 'grades.exam', project: 'grades.project' } as const;
  function keyLabel(k: string): string {
    if (k === 'ca') return $t('cat.ca');
    if (k.startsWith('ca:')) return $t(`cat.${k.slice(3)}` as Key);
    const [kind, n] = k.split(':') as [keyof typeof KIND_KEY, string];
    return `${$t(KIND_KEY[kind])} ${n}`;
  }
  let mainKeys = $derived(keys.filter((k) => !k.startsWith('ca:')));
  let partKeys = $derived(keys.filter((k) => k.startsWith('ca:')));

  // Each class's own title / date for the matched assessment, so "Test 1" is never a mystery.
  function subOf(r: CompareRow): string {
    const a = r.a;
    if (!a || a.kind === 'ca') return a?.normalised ? $t('an.convertedSub', { max: a.max }) : '';
    return [a.title.trim(), a.date ? $fmt.date(a.date, { day: 'numeric', month: 'short' }) : '', a.normalised ? $t('an.convertedSub', { max: a.max }) : ''].filter(Boolean).join(' · ');
  }
  function emptyOf(r: CompareRow & { priv?: boolean }): string {
    if (r.priv) return $t('an.cmpPrivate');
    if (!r.total) return $t('an.cmpNoStudents');
    if (!r.a) return $t('an.cmpNoItem', { what: keyLabel(key) });
    return $t('an.noMarksYet');
  }

  // Student list for a tapped segment (same sheet as the donuts).
  let byId = $derived(new Map($listStudents.map((s) => [s.id, s])));
  let pick = $state<{ row: CompareRow; band: BandId | 'none' } | null>(null);
  let listSort = $state<ListSort>('list');
  let pickIds = $derived.by(() => {
    if (!pick?.row.dist) return [];
    const d = pick.row.dist;
    return pick.band === 'none' ? d.notGraded : d.bands.find((b) => b.band === pick!.band)!.studentIds;
  });
  $effect(() => { void sem; void key; void valid.length; pick = null; });

  const n2 = (x: number | null | undefined) => (x === null || x === undefined ? '—' : String(Math.round(x * 100) / 100));
  let sortOptions = $derived(COMPARE_SORTS.map((v) => ({ value: v, label: $t(`an.cmpSort.${v}` as Key) })));
  let pickerOpen = $state(true);
</script>

<details class="picker card" bind:open={pickerOpen}>
  <summary>{$t('an.cmpPick')} <span class="cnt">{$t('an.cmpSelected', { n: valid.length })}</span></summary>
  <div class="acts">
    <button type="button" class="chip-btn" onclick={selectAllClasses}>{$t('an.cmpAll')}</button>
    <button type="button" class="chip-btn" onclick={clearAll} disabled={!valid.length}>{$t('an.cmpClear')}</button>
  </div>
  <div class="grp">
    <h3>{$t('an.highSchool')}</h3>
    <div class="chips">
      {#each $classes as c (c.id)}
        <button type="button" class="chip-toggle" aria-pressed={selected.has('c:' + c.id)} onclick={() => toggle('c:' + c.id)}><bdi>{c.name}</bdi></button>
        {#each $groups.filter((g) => g.classId === c.id) as g (g.id)}
          <button type="button" class="chip-toggle sub" aria-pressed={selected.has('g:' + g.id)} onclick={() => toggle('g:' + g.id)}><bdi>{$t('an.groupOpt', { cls: c.name, group: g.name })}</bdi></button>
        {/each}
      {/each}
    </div>
  </div>
  <PrivateCompareChips {selected} ontoggle={toggle} onlist={(l, lk) => { privList = l; privLocked = lk; }} />
  {#if privLocked}<p class="hint">{$t('an.lockedHint')}</p>{/if}
</details>

{#if valid.length < 2}
  <div class="card empty-card"><p class="empty">{$t('an.cmpNeedTwo')}</p></div>
{:else if loading}
  <div class="card empty-card" role="status"><p class="empty">{$t('an.loading')}</p></div>
{:else}
  <div class="opts">
    <label class="field what">
      <span>{$t('an.cmpWhat')}</span>
      <select class="input" value={key} onchange={(e) => (cmpKey = e.currentTarget.value)}>
        <optgroup label={$t('an.cmpMain')}>
          {#each mainKeys as k (k)}<option value={k}>{keyLabel(k)}</option>{/each}
        </optgroup>
        {#if partKeys.length}
          <optgroup label={$t('an.caDetails')}>
            {#each partKeys as k (k)}<option value={k}>{keyLabel(k)}</option>{/each}
          </optgroup>
        {/if}
      </select>
    </label>
    <div class="sort">
      <span class="lbl">{$t('an.cmpSortBy')}</span>
      <Segmented label={$t('an.cmpSortBy')} options={sortOptions} value={cmpSort} onchange={(v) => (cmpSort = v)} />
    </div>
  </div>

  <section class="bars" aria-labelledby="cmp-h">
    <div class="section-head"><h2 id="cmp-h">{keyLabel(key)}</h2></div>
    <ul class="key" aria-label={$t('an.bands')}>
      {#each BANDS as b (b.id)}
        <li><span class="sw" style="background:var(--band-{b.id})" aria-hidden="true">{b.symbol}</span>{$t(`an.band.${b.id}` as Key)} <small class="ltr-num">{bandRange(b)}</small></li>
      {/each}
    </ul>
    {#if !key.startsWith('ca')}<p class="meta">{$t('an.cmpMatchNote')}</p>{/if}
    <ul class="list">
      {#each rows as r (r.id)}
        <CompareBar row={r} sub={subOf(r)} empty={emptyOf(r)} onpick={(band) => (pick = { row: r, band })} />
      {/each}
    </ul>
  </section>

  <section class="tbl" aria-labelledby="cmp-t">
    <div class="section-head"><h2 id="cmp-t">{$t('an.cmpTable')}</h2></div>
    <div class="card tablecard flip-list">
      <table>
        <thead>
          <tr>
            <th scope="col" class="cls">{$t('an.cmpClass')}</th>
            <th scope="col">{$t('an.cmpGraded')}</th>
            <th scope="col">{$t('an.average')}</th>
            <th scope="col">{$t('an.passRate')}</th>
            {#each BANDS as b (b.id)}<th scope="col"><span class="sw" style="background:var(--band-{b.id})" aria-hidden="true">{b.symbol}</span> {$t(`an.band.${b.id}` as Key)}</th>{/each}
            <th scope="col">{$t('an.notGradedTitle')}</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as r (r.id)}
            <tr>
              <th scope="row" class="cls flip-text"><bdi>{r.name}</bdi></th>
              <td class="ltr-num">{r.sum?.graded ?? 0}/{r.total}</td>
              <td class="ltr-num">{n2(r.sum?.average)}</td>
              <td class="ltr-num">{r.sum?.passRate === null || r.sum?.passRate === undefined ? '—' : r.sum.passRate + '%'}</td>
              {#each BANDS as b, i (b.id)}
                {@const bk = r.dist?.graded ? r.dist.bands[i] : null}
                <td class="ltr-num">{bk ? `${bk.count} · ${bk.percent}%` : '—'}</td>
              {/each}
              <td class="ltr-num">{r.dist ? r.dist.notGraded.length : '—'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
{/if}

{#if pick}
  <BandSheet band={pick.band} title={`${pick.row.name} · ${keyLabel(key)}`} ids={pickIds} rows={pick.row.a?.rows ?? []}
             max={pick.row.a?.max ?? 20} {byId} bind:sort={listSort} onclose={() => (pick = null)} />
{/if}

<style>
  .picker { padding: 0; margin-top: 4px; }
  .picker summary { cursor: pointer; font-weight: 750; padding: 12px 14px; min-height: 48px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .picker summary:focus-visible { outline: 2px solid var(--accent); }
  .picker[open] { padding-bottom: 12px; }
  .picker > :not(summary) { margin-inline: 14px; }
  .cnt { color: var(--text-2); font-weight: 600; font-size: .85rem; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; }
  h3 { font-size: .8rem; color: var(--text-2); margin: 10px 2px 6px; font-weight: 700; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .picker :global(.chip-toggle) { min-height: 40px; padding: 0 14px; border-radius: 999px; border: 1.5px solid var(--line); background: var(--surface); color: var(--text); font-weight: 650; font-size: .86rem; cursor: pointer; }
  .picker :global(.chip-toggle.sub) { font-weight: 550; color: var(--text-2); }
  .picker :global(.chip-toggle[aria-pressed='true']) { background: var(--accent-soft); border-color: var(--accent); color: var(--text); }
  .picker :global(.chip-toggle[aria-pressed='true'])::before { content: '✓ '; }
  .hint { color: var(--text-2); font-size: .82rem; margin: 6px 4px 0; }
  .empty-card { margin-top: 12px; }
  .opts { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: end; margin-top: 12px; }
  .what { flex: 1 1 220px; margin: 0; }
  .what .input { min-height: 44px; }
  .sort { flex: 1 1 300px; display: flex; flex-direction: column; gap: 4px; }
  .lbl { font-size: .82rem; font-weight: 650; color: var(--text-2); }
  .bars, .tbl { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
  h2 { font-size: 1rem; }
  .meta { color: var(--text-2); font-size: .8rem; margin-inline: 4px; }
  .key { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .8rem; font-weight: 650; margin-inline: 4px; }
  .key li { display: flex; align-items: center; gap: 6px; }
  .key small { color: var(--text-3); font-weight: 500; }
  .sw { inline-size: 20px; block-size: 20px; border-radius: 6px; flex: none; display: inline-grid; place-items: center; color: #fff; font-weight: 800; font-size: .68rem; text-shadow: 0 0 2px rgba(0,0,0,.6); vertical-align: middle; }
  .list { container: cmp / inline-size; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .tablecard { padding: 0; overflow-x: auto; }
  table { border-collapse: collapse; inline-size: 100%; font-size: .84rem; }
  th, td { padding: 9px 10px; border-bottom: 1px solid var(--line); text-align: center; white-space: nowrap; }
  thead th { font-size: .74rem; color: var(--text-2); font-weight: 700; background: var(--surface-2); }
  .cls { text-align: start; white-space: normal; min-inline-size: 120px; position: sticky; inset-inline-start: 0; background: var(--surface); }
  thead .cls { background: var(--surface-2); }
  tbody th { font-weight: 700; }
  tbody tr:last-child > * { border-bottom: 0; }
</style>
