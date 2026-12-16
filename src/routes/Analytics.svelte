<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { classes, groups, students, listStudents, semesters, currentSemester, live } from '../lib/stores/data';
  import PrivatePickOptions from '../lib/analytics/PrivatePickOptions.svelte';
  import { settings } from '../lib/stores/settings';
  import { route, go } from '../lib/stores/router';
  import { semName } from '../lib/domain/labels';
  import { BANDS, bandCss, bandRange, type BandId } from '../lib/analytics/bands';
  import { createClassSelectors, selectSummary, selectDistribution, type Assessment, type TermData } from '../lib/analytics/analytics';
  import type { ListSort } from '../lib/analytics/donut';
  import Donut from '../lib/analytics/Donut.svelte';
  import BandSheet from '../lib/analytics/BandSheet.svelte';
  import Compare from '../lib/analytics/Compare.svelte';
  import type { CompareSort } from '../lib/analytics/compare';
  import { loadTermData, loadTermsData, readAnalyticsPrefs, writeAnalyticsPrefs } from '../lib/analytics/load';
  import { keyAssessments, compareKeys, pickKey } from '../lib/analytics/compare';
  import { atRisk, type ProgressCol, type ProgressPoint } from '../lib/analytics/progress';
  import ProgressChart from '../lib/analytics/ProgressChart.svelte';
  import AtRisk from '../lib/analytics/AtRisk.svelte';
  import { donutGridPng, savePng } from '../lib/analytics/exportImage';
  import { toast } from '../lib/stores/toast';
  import Icon from '../lib/ui/Icon.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';

  /**
   * Class analytics: pick a class / group and a term, see the summary strip, then one donut chart per
   * assessment (tests, exams, projects, CA total) and, collapsed below, one per CA component.
   * Tap a slice / legend row -> BandSheet lists the students in that band.
   * Display only: reads local data, writes nothing to the database or Firebase.
   * The last choice is remembered on this device only (localStorage `ta.analytics.v1`).
   */
  const saved = readAnalyticsPrefs();
  const q = $route.query.get('class');
  let sel = $state(q ? 'c:' + q : saved.sel);
  let term = $state<0 | 1 | 2 | 3>(saved.term);
  // Phase 3: single class or compare view (+ compare choices), remembered on this device with the rest.
  // Opening from the Dashboard with a class (?class=) always shows that class.
  let mode = $state<'single' | 'compare' | 'progress'>(q ? 'single' : saved.mode);
  let cmp = $state<string[]>(saved.cmp);
  let cmpKey = $state(saved.cmpKey);
  let cmpSort = $state<CompareSort>(saved.cmpSort);
  // Phase 4: progress inside the chosen term, or one assessment (Test 1, Exam 1, CA…) across the 3 terms.
  let progScope = $state<'term' | 'terms'>(saved.progScope);
  let progKey = $state(saved.progKey);
  // Private ids listed by PrivatePickOptions (none while the PIN lock is on).
  let privIds = $state<string[]>([]);
  let privLocked = $state(false);
  $effect(() => writeAnalyticsPrefs({ sel, term, mode, cmp, cmpKey, cmpSort, progScope, progKey }));

  // Fall back to the first class when nothing (or a deleted class/group) is selected.
  let validSel = $derived.by(() => {
    const [k, id] = [sel.slice(0, 1), sel.slice(2)];
    if (k === 'c' && $classes.some((c) => c.id === id)) return sel;
    if (k === 'g' && $groups.some((g) => g.id === id && $classes.some((c) => c.id === g.classId))) return sel;
    if (k === 'p' && privIds.includes(id)) return sel;
    return $classes[0] ? 'c:' + $classes[0].id : '';
  });
  let kind = $derived(validSel.slice(0, 1));
  let group = $derived(kind === 'g' ? $groups.find((g) => g.id === validSel.slice(2)) : undefined);
  let classId = $derived(kind === 'c' ? validSel.slice(2) : group?.classId ?? '');

  // Terms = the three semesters of the current school year; 0 = follow the current one.
  let yearSems = $derived($semesters.filter((s) => s.yearId === $currentSemester?.yearId).sort((a, b) => a.index - b.index));
  let termIdx = $derived(term || $currentSemester?.index || 1);
  let sem = $derived(yearSems.find((s) => s.index === termIdx) ?? $currentSemester);
  let termOptions = $derived(yearSems.map((s) => ({ value: String(s.index), label: semName(s, $t) })));

  const EMPTY: TermData = { items: [], entries: [], events: [], records: [], bases: [] };
  let data = $derived.by(() => { const c = classId, s = sem?.id ?? ''; return live(() => loadTermData(c, s), EMPTY); });
  // Until the first read answers, the store still holds the EMPTY placeholder: show "Loading…", not "no marks".
  let loading = $derived($data === EMPTY && !!classId && !!sem);

  let roster = $derived($students.filter((s) => s.classId === classId && s.active && (!group || s.groupId === group.id)));
  const sel$ = createClassSelectors();
  let assessments = $derived(sel$.assessments(roster, $data, $settings));
  let averages = $derived(sel$.termAverages(assessments));
  let summary = $derived(selectSummary(averages));
  let graded = $derived(assessments.filter((a) => a.kind !== 'ca'));
  let converted = $derived(sel$.normalised(assessments));
  let anyMark = $derived(graded.some((a) => a.rows.some((r) => r.mark !== null)));

  let caDetails = $derived(sel$.caDetails(roster, $data, $settings));

  // Chart titles: the item's own title, or "Test 1", "Test 2", "Exam 1"… when it has none.
  const KIND_KEY = { test: 'grades.test', exam: 'grades.exam', project: 'grades.project' } as const;
  let charts = $derived.by(() => {
    const seen = { test: 0, exam: 0, project: 0 };
    return assessments.map((a) => {
      if (a.kind === 'ca') return { a, title: $t('cat.ca'), sub: a.normalised ? $t('an.convertedSub', { max: a.max }) : '' };
      const kind = $t(KIND_KEY[a.kind]), n = ++seen[a.kind];
      const parts = [a.title.trim() ? `${kind} ${n}` : '', a.date ? $fmt.date(a.date, { day: 'numeric', month: 'short' }) : '', a.normalised ? $t('an.convertedSub', { max: a.max }) : ''];
      return { a, title: a.title.trim() || `${kind} ${n}`, sub: parts.filter(Boolean).join(' · ') };
    });
  });
  // ---- Progress (Phase 4)
  // Every assessment of the term in order (tests, exams, projects, CA total); one without marks is a gap.
  let withinCols = $derived(charts.map((c): ProgressCol => ({ id: c.a.id, label: c.title, sub: c.sub, a: c.a })));
  // Across terms: every term of the year for this class (one read), one selector set per term.
  const EMPTY_TERMS = new Map<string, TermData>();
  let termsData = $derived.by(() => {
    const c = classId, ids = mode === 'progress' && progScope === 'terms' ? yearSems.map((s) => s.id) : [];
    return live(() => loadTermsData(c, ids), EMPTY_TERMS);
  });
  let termsLoading = $derived($termsData === EMPTY_TERMS && !!classId && yearSems.length > 0);
  const termSel = new Map<string, ReturnType<typeof createClassSelectors>>();
  const selForTerm = (id: string) => termSel.get(id) ?? termSel.set(id, createClassSelectors()).get(id)!;
  let termMaps = $derived(yearSems.map((s) => keyAssessments(selForTerm(s.id).assessments(roster, $termsData.get(s.id) ?? EMPTY, $settings))));
  let progKeys = $derived(compareKeys(termMaps).filter((k) => !k.startsWith('ca:')));
  let pKey = $derived(pickKey(progKey, progKeys));
  function keyLabel(k: string): string {
    if (k === 'ca') return $t('cat.ca');
    const [kd, num] = k.split(':') as [keyof typeof KIND_KEY, string];
    return `${$t(KIND_KEY[kd])} ${num}`;
  }
  let acrossCols = $derived(yearSems.map((s, i): ProgressCol => {
    const a = termMaps[i]?.get(pKey) ?? null;
    const sub = a && a.kind !== 'ca' ? [a.title.trim(), a.date ? $fmt.date(a.date, { day: 'numeric', month: 'short' }) : ''].filter(Boolean).join(' · ') : '';
    return { id: s.id, label: semName(s, $t), sub, a };
  }));
  const emptyCol = (c: ProgressCol) => (c.a ? $t('an.noMarksYet') : $t('an.cmpNoItem', { what: keyLabel(pKey) }));
  function pickPoint(p: ProgressPoint, band: BandId | 'none') {
    if (!p.a) return;
    pick = { a: p.a, title: progScope === 'terms' ? `${keyLabel(pKey)} · ${p.label}` : p.label, band };
  }

  // ---- At risk (Phase 4): under 10 in 2+ assessments of this term (tests, exams, projects, CA total).
  let risk = $derived(atRisk(assessments));
  let riskLabels = $derived(new Map(charts.map((c) => [c.a.id, c.title])));
  let riskNames = $derived(new Map(roster.map((s) => [s.id, s.name])));

  // ---- Save as image / print (Phase 4): the donut grid of this class and term, made in the browser.
  let selName = $derived(group ? $t('an.groupOpt', { cls: $classes.find((c) => c.id === classId)?.name ?? '', group: group.name }) : $classes.find((c) => c.id === classId)?.name ?? '');
  let termName = $derived(sem ? semName(sem, $t) : '');
  let saving = $state(false);
  async function saveImage() {
    if (saving) return;
    saving = true;
    try {
      const blob = await donutGridPng(charts.map((c) => ({ title: c.title, sub: c.sub, dist: selectDistribution(c.a.rows) })), {
        heading: selName, subheading: `${$t('an.title')} · ${termName}`,
        band: (b) => $t(`an.band.${b}` as Key), graded: $t('an.gradedShort'), above: (p) => $t('an.aboveShort', { p }),
        noMarks: $t('an.noMarksYet'), notGraded: (n) => $t('an.notGradedBtn', { n }), footer: $t('an.imgFooter')
      }, $settings.language === 'ar');
      const safe = `${selName}-${termName}`.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 80);
      if ((await savePng(blob, `analytics-${safe}.png`)) === 'saved') toast($t('an.imgSaved'));
    } catch (e) {
      console.error(e);
      toast($t('an.imgFailed'));
    } finally { saving = false; }
  }

  let detailCharts = $derived(caDetails.map((a) => ({ a, title: $t(`cat.${a.category}` as Key), sub: '' })));

  // Student list for a tapped band. Names, photos and pasted order come from the pure list order store.
  let byId = $derived(new Map($listStudents.map((s) => [s.id, s])));
  let pick = $state<{ a: Assessment; title: string; band: BandId | 'none' } | null>(null);
  let listSort = $state<ListSort>('list');
  let pickIds = $derived.by(() => {
    if (!pick) return [];
    const d = selectDistribution(pick.a.rows);
    return pick.band === 'none' ? d.notGraded : d.bands.find((b) => b.band === pick!.band)!.studentIds;
  });
  // Close the list when the class, group or term changes under it.
  $effect(() => { void classId; void sem; void group; void mode; void progScope; void pKey; pick = null; });

  const n2 = (x: number | null) => (x === null ? '—' : String(Math.round(x * 100) / 100));
  const convLabel = (a: (typeof assessments)[number]) => (a.kind === 'ca' ? $t('an.caNormalised', { max: a.max }) : `${a.title} (/${a.max})`);
</script>

<svelte:head>{@html `<style>${bandCss()}</style>`}</svelte:head>

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => go('dashboard')} aria-label={$t('dash.title')}><Icon name="back" /></button>
    <h1>{$t('an.title')}</h1>
  </div>

  {#if !$classes.length}
    <div class="card empty-card"><p class="empty">{$t('an.noClasses')}</p><button class="btn" onclick={() => go('classes')}>{$t('nav.classes')}</button></div>
  {:else}
    <div class="mode no-print">
      <Segmented label={$t('an.mode')} value={mode} onchange={(v) => (mode = v)}
        options={[{ value: 'single', label: $t('an.modeSingle') }, { value: 'compare', label: $t('an.modeCompare') }, { value: 'progress', label: $t('an.modeProgress') }]} />
    </div>
    {#if mode === 'compare'}
      {#if termOptions.length}
        <div class="term solo"><Segmented label={$t('an.term')} options={termOptions} value={String(termIdx)} onchange={(v) => (term = Number(v) as 1 | 2 | 3)} /></div>
      {/if}
      <Compare {sem} bind:cmp bind:cmpKey bind:cmpSort />
    {:else}
    <p class="print-only print-head">{selName} · {termName}</p>
    <div class="controls no-print">
      <label class="pick">
        <span class="sr">{$t('an.class')}</span>
        <Icon name="classes" size={20} />
        <select class="input" value={validSel} onchange={(e) => (sel = e.currentTarget.value)} dir="auto" aria-label={$t('an.class')}>
          <optgroup label={$t('an.highSchool')}>
            {#each $classes as c (c.id)}
              <option value={'c:' + c.id}>{c.name}</option>
              {#each $groups.filter((g) => g.classId === c.id) as g (g.id)}
                <option value={'g:' + g.id}>{$t('an.groupOpt', { cls: c.name, group: g.name })}</option>
              {/each}
            {/each}
          </optgroup>
          <PrivatePickOptions onlist={(ids, l) => { privIds = ids; privLocked = l; }} />
        </select>
      </label>
      {#if kind !== 'p' && termOptions.length && !(mode === 'progress' && progScope === 'terms')}
        <div class="term">
          <Segmented label={$t('an.term')} options={termOptions} value={String(termIdx)} onchange={(v) => (term = Number(v) as 1 | 2 | 3)} />
        </div>
      {/if}
    </div>
    {#if privLocked}<p class="hint">{$t('an.lockedHint')}</p>{/if}

    {#if kind === 'p'}
      <div class="card empty-card"><p class="empty">{$t('an.privateEmpty')}</p></div>
    {:else if !roster.length}
      <div class="card empty-card"><p class="empty">{$t('an.noStudents')}</p></div>
    {:else if loading || (mode === 'progress' && progScope === 'terms' && termsLoading)}
      <div class="card empty-card" role="status"><p class="empty">{$t('an.loading')}</p></div>
    {:else if mode === 'progress'}
      <div class="popts">
        <div class="scope"><Segmented label={$t('an.prScope')} value={progScope} onchange={(v) => (progScope = v)}
          options={[{ value: 'term', label: $t('an.prScopeTerm') }, { value: 'terms', label: $t('an.prScopeTerms') }]} /></div>
        {#if progScope === 'terms' && yearSems.length}
          <label class="field what">
            <span>{$t('an.cmpWhat')}</span>
            <select class="input" value={pKey} onchange={(e) => (progKey = e.currentTarget.value)}>
              {#each progKeys as k (k)}<option value={k}>{keyLabel(k)}</option>{/each}
            </select>
          </label>
        {/if}
      </div>
      <section class="charts" aria-labelledby="an-prog">
        <div class="section-head"><h2 id="an-prog">{progScope === 'terms' ? $t('an.prTitleTerms', { what: keyLabel(pKey) }) : $t('an.prTitleTerm', { term: termName })}</h2></div>
        <ul class="key" aria-label={$t('an.bands')}>
          {#each BANDS as b (b.id)}
            <li><span class="sw" style="background:var(--band-{b.id})" aria-hidden="true">{b.symbol}</span>{$t(`an.band.${b.id}` as Key)} <small class="ltr-num">{bandRange(b)}</small></li>
          {/each}
        </ul>
        {#if progScope === 'terms' && !yearSems.length}
          <div class="card empty-card"><p class="empty">{$t('an.prNoTerms')}</p></div>
        {:else if progScope === 'term' && !graded.length}
          <div class="card empty-card"><p class="empty">{$t('an.prNoItems')}</p></div>
        {:else}
          <p class="meta">{$t('an.prGapNote')}</p>
          <ProgressChart cols={progScope === 'terms' ? acrossCols : withinCols} empty={emptyCol} onpick={pickPoint} />
          {#if progScope === 'terms' && !pKey.startsWith('ca')}<p class="meta">{$t('an.cmpMatchNote')}</p>{/if}
        {/if}
      </section>
    {:else}
      <!-- Summary strip: each student's term average (tests, exams, projects; /20). Ungraded = left out. -->
      <section class="strip" aria-label={$t('an.title')}>
        <div class="stat"><span class="k">{$t('an.average')}</span><span class="v num ltr-num">{n2(summary.average)}{#if summary.average !== null}<small>/20</small>{/if}</span></div>
        <div class="stat"><span class="k">{$t('an.highest')}</span><span class="v num ltr-num">{n2(summary.highest)}</span></div>
        <div class="stat"><span class="k">{$t('an.lowest')}</span><span class="v num ltr-num">{n2(summary.lowest)}</span></div>
        <div class="stat"><span class="k">{$t('an.passRate')}</span><span class="v num ltr-num">{summary.passRate === null ? '—' : summary.passRate + '%'}</span></div>
        <div class="stat"><span class="k">{$t('an.students')}</span><span class="v num ltr-num">{summary.total}</span><small class="sub">{$t('an.gradedOf', { g: summary.graded, n: summary.total })}</small></div>
      </section>
      <p class="hint">{$t('an.summaryNote')}{summary.total - summary.graded ? ' · ' + $t('an.notGraded', { n: summary.total - summary.graded }) : ''}</p>

      {#if !anyMark}
        <div class="card empty-card"><p class="empty">{$t('an.noMarks')}</p></div>
      {:else}
        <div class="risk"><AtRisk list={risk} labels={riskLabels} names={riskNames} /></div>
      {/if}

      <!-- One donut per assessment, then CA components collapsed below. Display only. -->
      <section aria-labelledby="an-charts" class="charts">
        <div class="section-head head-acts">
          <h2 id="an-charts">{$t('an.mainCharts')}</h2>
          <div class="acts no-print">
            <button type="button" class="chip-btn" onclick={saveImage} disabled={saving || !charts.length}>{$t('an.saveImage')}</button>
            <button type="button" class="chip-btn" onclick={() => print()}>{$t('an.print')}</button>
          </div>
        </div>
        <ul class="key" aria-label={$t('an.bands')}>
          {#each BANDS as b (b.id)}
            <li><span class="sw" style="background:var(--band-{b.id})" aria-hidden="true">{b.symbol}</span>{$t(`an.band.${b.id}` as Key)} <small class="ltr-num">{bandRange(b)}</small></li>
          {/each}
        </ul>
        <p class="meta">{$t('an.belowAbove')}</p>
        {#if converted.length}<p class="meta">{$t('an.normalised', { list: converted.map(convLabel).join(', ') })}</p>{/if}
        <div class="grid">
          {#each charts as c (c.a.id)}
            <Donut title={c.title} sub={c.sub} dist={selectDistribution(c.a.rows)} onpick={(band) => (pick = { a: c.a, title: c.title, band })} />
          {/each}
        </div>

        {#if detailCharts.length}
          <details class="more">
            <summary>{$t('an.caDetails')} <span class="ltr-num">({detailCharts.length})</span></summary>
            <p class="meta">{$t('an.caDetailsNote')}</p>
            <div class="grid">
              {#each detailCharts as c (c.a.id)}
                <Donut title={c.title} dist={selectDistribution(c.a.rows)} onpick={(band) => (pick = { a: c.a, title: c.title, band })} />
              {/each}
            </div>
          </details>
        {/if}
      </section>
    {/if}
    {/if}
  {/if}
</div>

{#if pick && mode !== 'compare'}
  <BandSheet band={pick.band} title={pick.title} ids={pickIds} rows={pick.a.rows} max={pick.a.max} {byId}
             bind:sort={listSort} onclose={() => (pick = null)} />
{/if}

<style>
  .page-title { display: flex; align-items: center; gap: 8px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .controls { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 8px; }
  .pick { flex: 1 1 260px; display: flex; align-items: center; gap: 10px; background: var(--surface); border-radius: var(--r-md); padding-block: 4px; padding-inline: 14px 4px; box-shadow: var(--shadow-1); color: var(--text-2); min-width: 0; }
  .pick .input { border: 0; background: transparent; box-shadow: none; flex: 1; min-width: 0; font-weight: 700; color: var(--text); min-height: 44px; }
  .term { flex: 1 1 300px; }
  .mode { max-inline-size: 420px; margin-bottom: 12px; }
  .term.solo { margin-bottom: 8px; }
  .hint { color: var(--text-2); font-size: .82rem; margin: 6px 4px 12px; }
  .strip { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin-top: 8px; }
  .stat { background: var(--surface); border-radius: var(--r-md); box-shadow: var(--shadow-1); padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .k { color: var(--text-2); font-size: .8rem; font-weight: 650; }
  .v { font-size: 1.6rem; font-weight: 800; color: var(--text); }
  .v small { font-size: .85rem; color: var(--text-3); margin-inline-start: 2px; }
  .sub { color: var(--text-3); font-size: .74rem; }
  .charts { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
  .charts h2 { font-size: 1rem; }
  .meta { color: var(--text-2); font-size: .8rem; margin-inline: 4px; }
  .key { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .8rem; font-weight: 650; margin-inline: 4px; }
  .key li { display: flex; align-items: center; gap: 6px; }
  .key small { color: var(--text-3); font-weight: 500; }
  .sw { inline-size: 20px; block-size: 20px; border-radius: 6px; flex: none; display: grid; place-items: center; color: #fff; font-weight: 800; font-size: .68rem; text-shadow: 0 0 2px rgba(0,0,0,.6); }
  /* 2 columns on a phone, 3 on a tablet / small laptop, 4 on a wide screen. */
  .grid { display: grid; gap: 10px; grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 4px; }
  @media (min-width: 640px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (min-width: 1000px) { .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; } }
  .more { margin-top: 10px; }
  .more summary { cursor: pointer; font-weight: 750; padding: 12px 14px; background: var(--surface); border-radius: var(--r-md); box-shadow: var(--shadow-1); min-height: 48px; display: flex; align-items: center; gap: 6px; }
  .more summary:focus-visible { outline: 2px solid var(--accent); }
  .more[open] summary { margin-bottom: 8px; }
  .empty-card { margin-top: 12px; }
  .risk { margin-top: 12px; }
  .popts { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: end; margin-top: 4px; }
  .scope { flex: 1 1 280px; max-inline-size: 420px; }
  .what { flex: 1 1 200px; margin: 0; }
  .what .input { min-height: 44px; }
  .head-acts { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .acts { display: flex; gap: 6px; flex-wrap: wrap; }
  .print-only { display: none; }

  /* Print (browser print / "Save as PDF"): only the class result, light colours, nothing interactive. */
  @media print {
    /* The at-risk list names students: never on a printout meant to be shown to a class. */
    :global(nav), :global(aside.side), :global(.banner), .no-print, .risk, :global(.ng) { display: none !important; }
    :global(main) { margin: 0 !important; padding: 0 !important; }
    :global(.view) { animation: none !important; }
    :global(html), :global(body) {
      --bg: #fff !important; --surface: #fff !important; --surface-2: #eef1ee !important; --line: #d0d6d2 !important;
      --text: #1a1d1b !important; --text-2: #454c48 !important; --text-3: #5f6662 !important;
      --band-low: #C93636 !important; --band-weak: #E8902A !important; --band-fair: #5DBE9A !important; --band-strong: #1F6B40 !important;
      background: #fff !important; color: #1a1d1b !important; print-color-adjust: exact; -webkit-print-color-adjust: exact;
    }
    .print-only { display: block; }
    .print-head { font-weight: 800; font-size: 1.1rem; margin: 0 0 8px; }
    .stat, :global(.donut) { box-shadow: none !important; border: 1px solid #d0d6d2; break-inside: avoid; }
    .grid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
    .more:not([open]) { display: none; }
  }
</style>
