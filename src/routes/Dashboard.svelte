<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, students, currentSemester, live } from '../lib/stores/data';
  import { settings } from '../lib/stores/settings';
  import { route, go } from '../lib/stores/router';
  import { CATEGORIES, type Category, type AssessmentEvent, type AttendanceRecord, type GradedItem, type GradeEntry } from '../lib/db/types';
  import { summarise, struggling, distribution, averages, weeklyAttendance, BANDS, type Band, type Reason } from '../lib/domain/dashboard';
  import { markStats } from '../lib/domain/grades';
  import { CAT_TONE } from '../lib/domain/categories';
  import Icon, { type IconName } from '../lib/ui/Icon.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';

  // Everything is computed on this device from local data; nothing is sent anywhere.
  let sel = $state($route.query.get('class') ?? 'all');
  $effect(() => { if (sel !== 'all' && $classes.length && !$classes.some((c) => c.id === sel)) sel = 'all'; });
  let semId = $derived($currentSemester?.id ?? '');

  type Raw = { events: AssessmentEvent[]; records: AttendanceRecord[]; items: { item: GradedItem; entries: GradeEntry[] }[] };
  let raw = $derived.by(() => { const s = semId, c = sel; return live<Raw>(async () => {
    const ids = c === 'all' ? (await db.classes.toArray()).filter((x) => !x.deleted).map((x) => x.id) : [c];
    const out: Raw = { events: [], records: [], items: [] };
    for (const id of ids) {
      out.events.push(...(await db.assessmentEvents.where('[classId+semesterId]').equals([id, s]).toArray()).filter((e) => !e.deleted));
      out.records.push(...(await db.attendanceRecords.where('[classId+semesterId+date]').between([id, s, ''], [id, s, '￿']).toArray()).filter((r) => !r.deleted));
      for (const item of (await db.gradedItems.where('[classId+semesterId]').equals([id, s]).toArray()).filter((i) => !i.deleted))
        out.items.push({ item, entries: (await db.gradeEntries.where('itemId').equals(item.id).toArray()).filter((e) => !e.deleted) });
    }
    out.items.sort((a, b) => b.item.date.localeCompare(a.item.date));
    return out;
  }, { events: [], records: [], items: [] }); });

  let roster = $derived($students.filter((s) => s.active && (sel === 'all' ? $classes.some((c) => c.id === s.classId) : s.classId === sel)));
  let className = $derived(new Map($classes.map((c) => [c.id, c.name])));
  let sum = $derived(summarise(roster, $raw.events, $raw.records, $settings));
  let avg = $derived(averages(sum));
  let dist = $derived(distribution(sum));
  let weeks = $derived(weeklyAttendance($raw.records));
  let flagged = $derived(struggling(sum, $settings.thresholds));
  let hasData = $derived($raw.events.length > 0 || $raw.records.length > 0);

  const one = (x: number) => (Math.round(x * 10) / 10).toString();
  const pW = $derived($settings.weights.participation);

  // ---- bold cards (the small bars inside are real data, decorative only; the full charts are below) ----
  let cards = $derived([
    { key: 'dash.caAverage' as Key, icon: 'dashboard' as IconName, color: 'var(--bold-blue)', value: avg.ca === null ? '—' : one(avg.ca), unit: '/20', bars: BANDS.map((b) => dist[b]).reverse() },
    { key: 'dash.attendanceRate' as Key, icon: 'attendance' as IconName, color: 'var(--bold-pink)', value: avg.att === null ? '—' : String(Math.round(avg.att)), unit: '%', bars: weeks.map((w) => w.rate) },
    { key: 'dash.participation' as Key, icon: 'participation' as IconName, color: 'var(--bold-green)', value: roster.length ? one(avg.cat.participation) : '—', unit: '/' + pW, bars: [] as number[] }
  ]);
  const mini = (b: number[]) => { const m = Math.max(1, ...b); return b.map((v) => Math.max(3, (v / m) * 34)); };

  // ---- donut: students by band. Ordinal one-hue ramp (validated light & dark), 2px surface gaps ----
  const R = 54, C = 2 * Math.PI * R, GAP = 2;
  let seg = $derived.by(() => {
    const total = sum.length || 1;
    let acc = 0;
    return BANDS.map((b) => {
      const len = (dist[b] / total) * C;
      const s = { band: b, n: dist[b], pct: Math.round((dist[b] / total) * 100), dash: Math.max(0, len - (dist[b] && dist[b] < sum.length ? GAP : 0)), off: -acc };
      acc += len;
      return s;
    });
  });
  let hoverBand = $state<Band | null>(null);
  let hoverWeek = $state<number | null>(null);
  let hoverCat = $state<Category | null>(null);

  let showTable = $state(false);
  let tableRows = $derived([...sum].sort((a, b) => a.ca - b.ca));

  function reasonText(r: Reason) {
    const th = $settings.thresholds;
    if (r.kind === 'ca') return $t('dash.rCa', { v: one(r.value), th: th.caBelow });
    if (r.kind === 'att') return $t('dash.rAtt', { v: Math.round(r.value), th: th.attendanceBelowPct });
    return $t('dash.rMinus', { v: r.value, days: 30 });
  }
  const rTone = { ca: 'pink', att: 'blue', minus: 'orange' } as const;
  const rIcon = { ca: 'dashboard', att: 'attendance', minus: 'behavior' } as const;
  const f2 = (x: number | null) => (x === null ? '—' : (Math.round(x * 100) / 100).toString());
  const weekLabel = (iso: string) => $fmt.date(iso + 'T12:00', { day: 'numeric', month: 'short' });
</script>

<div class="page">
  <div class="page-title"><h1>{$t('dash.title')}</h1><span class="tright"><button class="chip-btn an-link" onclick={() => go(sel === 'all' ? 'analytics' : 'analytics?class=' + sel)}><Icon name="dashboard" size={16} />{$t('an.title')}</button><SemesterChip /></span></div>

  {#if !$classes.length}
    <div class="card empty-card"><p class="empty">{$t('dash.emptyHint')}</p><button class="btn" onclick={() => go('classes')}>{$t('nav.classes')}</button></div>
  {:else}
    <label class="pick">
      <span class="sr">{$t('student.class')}</span>
      <Icon name="classes" size={20} />
      <select class="input" bind:value={sel} dir="auto">
        <option value="all">{$t('dash.allClasses')}</option>
        {#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      </select>
    </label>

    <div class="bold-grid">
      {#each cards as c (c.key)}
        <article class="bold" style="--c:{c.color}">
          <div class="wave" aria-hidden="true"></div>
          <div class="txt"><h2>{$t(c.key)}</h2><span class="val num">{c.value}<small>{c.value === '—' ? '' : c.unit}</small></span></div>
          <span class="ico"><Icon name={c.icon} size={30} stroke={1.6} /></span>
          {#if c.bars.length}
            <svg class="bars" viewBox="0 0 {c.bars.length * 20} 36" aria-hidden="true">
              {#each mini(c.bars) as h, i (i)}<rect x={i * 20 + 2} y={36 - h} width="14" height={h} rx="4" />{/each}
            </svg>
          {/if}
        </article>
      {/each}
    </div>
    <p class="sub">{$t('dash.nStudents', { n: roster.length })}{hasData ? '' : ' · ' + $t('dash.noDataYet')}</p>

    <!-- Struggling students: the reason for each flag is always shown -->
    <div class="section-head"><h2>{$t('dash.struggling')}</h2><span class="count num">{flagged.length}</span></div>
    <div class="card">
      {#if !flagged.length}
        <p class="empty ok"><Icon name="check" size={20} />{hasData ? $t('dash.noneStruggling') : $t('dash.noDataYet')}</p>
      {:else}
        <ul class="flags flip-list">
          {#each flagged as f (f.student.id)}
            {@const st = roster.find((s) => s.id === f.student.id)}
            <li>
              <button class="frow" onclick={() => go('student/' + f.student.id)}>
                <StudentChip name={f.student.name} photo={st?.photo} size={40}>
                  {#snippet after()}{#if sel === 'all' && st}<small class="fcl"><bdi>{className.get(st.classId)}</bdi></small>{/if}{/snippet}
                  <span class="reasons">
                    {#each f.reasons as r (r.kind)}
                      <span class="rc flip-text" style="--tile:var(--{rTone[r.kind]}); --ink:var(--{rTone[r.kind]}-ink)"><Icon name={rIcon[r.kind]} size={14} />{reasonText(r)}</span>
                    {/each}
                  </span>
                </StudentChip>
                <span class="chev"><Icon name="chevron" size={18} /></span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      <button class="link-btn th" onclick={() => go('scoring')}>{$t('dash.thresholds', { ca: $settings.thresholds.caBelow, att: $settings.thresholds.attendanceBelowPct, m: $settings.thresholds.netMinusesIn30Days })}</button>
    </div>

    <div class="charts">
      <!-- Donut: how the class is spread across CA bands -->
      <section class="card chart">
        <h2>{$t('dash.distribution')}</h2>
        <p class="readout" aria-live="polite">
          {#if hoverBand}{$t(`dash.band.${hoverBand}` as Key)}: <strong class="num">{dist[hoverBand]}</strong> · {seg.find((s) => s.band === hoverBand)?.pct}%
          {:else}{$t('dash.distHint')}{/if}
        </p>
        <div class="donut-wrap">
          <svg viewBox="0 0 140 140" class="donut" role="img" aria-label={$t('dash.distribution')}>
            <circle cx="70" cy="70" r={R} class="track" />
            {#if sum.length}
              {#each seg as s (s.band)}
                {#if s.n}
                  <circle cx="70" cy="70" r={R} class="seg b-{s.band}" class:dim={hoverBand && hoverBand !== s.band}
                    stroke-dasharray="{s.dash} {C}" stroke-dashoffset={s.off} transform="rotate(-90 70 70)"
                    role="presentation" onpointerenter={() => (hoverBand = s.band)} onpointerleave={() => (hoverBand = null)} onclick={() => (hoverBand = hoverBand === s.band ? null : s.band)} />
                {/if}
              {/each}
            {/if}
            <text x="70" y="68" class="c-big">{sum.length}</text>
            <text x="70" y="86" class="c-sm">{$t('dash.students')}</text>
          </svg>
          <ul class="legend">
            {#each seg as s (s.band)}
              <li>
                <button class="lg" class:on={hoverBand === s.band} onclick={() => (hoverBand = hoverBand === s.band ? null : s.band)} onfocus={() => (hoverBand = s.band)} onblur={() => (hoverBand = null)}>
                  <span class="sw b-{s.band}"></span>
                  <span class="ln">{$t(`dash.band.${s.band}` as Key)}<small>{$t(`dash.range.${s.band}` as Key)}</small></span>
                  <span class="lv num">{s.n}</span>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      </section>

      <!-- Average per CA category, as % of its weight. Single series = single hue, no legend -->
      <section class="card chart">
        <h2>{$t('dash.byCategory')}</h2>
        <p class="readout" aria-live="polite">
          {#if hoverCat}{$t(`cat.${hoverCat}` as Key)}: <strong class="num">{one(avg.cat[hoverCat])}</strong>/{$settings.weights[hoverCat]}
          {:else}{$t('dash.catHint')}{/if}
        </p>
        <div class="hbars">
          {#each CATEGORIES as c (c)}
            {@const w = $settings.weights[c]}
            {@const p = w && roster.length ? (avg.cat[c] / w) * 100 : 0}
            <button class="hb" onpointerenter={() => (hoverCat = c)} onpointerleave={() => (hoverCat = null)} onfocus={() => (hoverCat = c)} onblur={() => (hoverCat = null)} onclick={() => (hoverCat = c)}>
              <span class="hl"><span class="dot" style="background:var(--{CAT_TONE[c]}-ink)"></span>{$t(`cat.${c}` as Key)}</span>
              <span class="ht"><span class="hf" style="inline-size:{p}%"></span></span>
              <span class="hv num">{roster.length ? one(avg.cat[c]) : '—'}<small>/{w}</small></span>
            </button>
          {/each}
        </div>
      </section>

      <!-- Weekly attendance rate -->
      <section class="card chart wide">
        <h2>{$t('dash.weekly')}</h2>
        <p class="readout" aria-live="polite">
          {#if hoverWeek !== null && weeks[hoverWeek]}{$t('dash.weekOf', { d: weekLabel(weeks[hoverWeek].week) })}: <strong class="num">{weeks[hoverWeek].rate}%</strong> · {$t('dash.records', { n: weeks[hoverWeek].sessions })}
          {:else}{weeks.length ? $t('dash.weekHint') : $t('dash.noAtt')}{/if}
        </p>
        {#if weeks.length}
          <div class="vbars" dir="ltr">
            <div class="grid" aria-hidden="true"><span style="top:0">100</span><span style="top:50%">50</span><span style="top:100%">0</span></div>
            {#each weeks as w, i (w.week)}
              <button class="vb" class:dim={hoverWeek !== null && hoverWeek !== i} aria-label="{weekLabel(w.week)}: {w.rate}%"
                onpointerenter={() => (hoverWeek = i)} onpointerleave={() => (hoverWeek = null)} onfocus={() => (hoverWeek = i)} onblur={() => (hoverWeek = null)} onclick={() => (hoverWeek = i)}>
                <span class="col"><span class="fill" style="block-size:{Math.max(2, w.rate)}%"></span></span>
                <span class="wl">{weekLabel(w.week)}</span>
              </button>
            {/each}
          </div>
        {/if}
      </section>

      <!-- Tests, exams, projects: each shown on its own, never combined with CA -->
      <section class="card chart wide">
        <h2>{$t('grades.title2')}</h2>
        <p class="readout">{$t('grades.separate')}</p>
        {#if !$raw.items.length}
          <p class="empty">{$t('grades.none')}</p>
        {:else}
          <ul class="glist flip-list">
            {#each $raw.items as g (g.item.id)}
              {@const st = markStats(g.entries)}
              <li><button class="grow" onclick={() => go('grade/' + g.item.id)}>
                <span class="gt"><bdi>{g.item.title}</bdi><small class="flip-text">{$t(`grades.${g.item.type}` as Key)}{sel === 'all' ? ' · ' : ''}{#if sel === 'all'}<bdi>{className.get(g.item.classId)}</bdi>{/if} · {$fmt.date(g.item.date + 'T12:00', { day: 'numeric', month: 'short' })}</small></span>
                <span class="gs num"><small>{$t('grades.avg')}</small>{f2(st.avg)}</span>
                <span class="gs num"><small>{$t('grades.high')}</small>{f2(st.max)}</span>
                <span class="gs num"><small>{$t('grades.low')}</small>{f2(st.min)}</span>
              </button></li>
            {/each}
          </ul>
        {/if}
      </section>
    </div>

    <!-- Table view: the same numbers as text -->
    <button class="btn ghost tbtn" onclick={() => (showTable = !showTable)} aria-expanded={showTable}>
      <Icon name="list" size={18} />{showTable ? $t('dash.hideTable') : $t('dash.showTable')}
    </button>
    {#if showTable}
      <div class="card tablecard flip-list">
        <table>
          <thead><tr><th>{$t('dash.student')}</th><th>{$t('dash.ca')}</th><th>{$t('dash.att')}</th><th>{$t('dash.minus30')}</th></tr></thead>
          <tbody>
            {#each tableRows as r (r.id)}
              <tr><td><bdi>{r.name}</bdi></td><td class="num ltr-num">{one(r.ca)}</td><td class="num ltr-num">{r.attRate === null ? '—' : Math.round(r.attRate) + '%'}</td><td class="num ltr-num">{r.recentNetMinus}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</div>

<style>
  .page-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .tright { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .an-link { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; }
  .pick { display: flex; align-items: center; gap: 10px; background: var(--surface); border-radius: var(--r-md); padding: 4px 4px 4px 14px; padding-inline: 14px 4px; box-shadow: var(--shadow-1); margin-bottom: 14px; color: var(--text-2); }
  .pick .input { border: 0; background: transparent; box-shadow: none; flex: 1; min-width: 0; font-weight: 700; color: var(--text); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .bold-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
  .bold { position: relative; overflow: hidden; background: var(--c); color: #fff; border-radius: var(--r-lg); padding: 20px; min-height: 150px; display: flex; flex-direction: column; justify-content: space-between; }
  .wave { position: absolute; inset-block: 0; inset-inline-end: 0; width: 38%; background: rgba(0,0,0,.08); border-start-start-radius: 60px 50%; border-end-start-radius: 60px 50%; }
  .txt { position: relative; display: flex; flex-direction: column; gap: 6px; }
  .txt h2 { font-size: 1.05rem; }
  .val { font-size: 2rem; font-weight: 800; }
  .val small { font-size: 1rem; opacity: .8; margin-inline-start: 2px; }
  .ico { position: absolute; top: 20px; inset-inline-end: 20px; width: 52px; height: 52px; border: 2px solid rgba(255,255,255,.85); border-radius: 14px; display: grid; place-items: center; }
  .bars { position: relative; height: 36px; max-width: 160px; fill: rgba(255,255,255,.4); margin-top: 10px; align-self: flex-start; }
  .sub { color: var(--text-2); font-size: .85rem; margin: 10px 4px 0; }
  .count { background: var(--pink); color: var(--pink-ink); font-weight: 800; border-radius: 999px; padding: 2px 10px; font-size: .85rem; }
  .ok { display: flex; align-items: center; gap: 8px; justify-content: center; color: var(--accent-strong); }
  .flags { list-style: none; margin: 0; padding: 0; }
  .frow { width: 100%; border: 0; background: none; display: flex; align-items: center; gap: 12px; padding: 10px 2px; border-bottom: 1px solid var(--line); text-align: start; color: var(--text); }
  .frow { --chip-name-weight: 700; --chip-gap: 12px; }
  .fcl { color: var(--text-2); font-weight: 600; font-size: .8rem; }
  .reasons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 3px; }
  .rc { display: inline-flex; align-items: center; gap: 5px; background: var(--tile); color: var(--text); border-radius: 999px; padding: 4px 10px; font-size: .78rem; font-weight: 650; }
  .rc :global(svg) { color: var(--ink); }
  .chev { color: var(--text-3); }
  .th { margin-top: 10px; font-size: .8rem; color: var(--text-2); text-align: start; }
  .charts { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); margin-top: 18px; }
  .chart { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .chart h2 { font-size: 1.02rem; }
  .wide { grid-column: 1 / -1; }
  .readout { color: var(--text-2); font-size: .85rem; min-height: 1.3em; }
  .readout strong { color: var(--text); }
  /* ordinal ramp: struggling (lightest) -> excellent (darkest); dark mode flips so "more" stays higher-contrast */
  .b-struggling { --b: #7DC4A0; } .b-average { --b: #4FAE82; } .b-good { --b: #2F7D5B; } .b-excellent { --b: #1A4D37; }
  :global([data-theme='dark']) .b-struggling { --b: #1F5A40; } :global([data-theme='dark']) .b-average { --b: #2F8562; }
  :global([data-theme='dark']) .b-good { --b: #4DB386; } :global([data-theme='dark']) .b-excellent { --b: #8FDDB6; }
  .donut-wrap { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; justify-content: center; }
  .donut { width: 150px; height: 150px; flex: none; }
  .track { fill: none; stroke: var(--surface-2); stroke-width: 20; }
  .seg { fill: none; stroke: var(--b); stroke-width: 20; cursor: pointer; transition: opacity .15s; }
  .seg.dim { opacity: .35; }
  .c-big { text-anchor: middle; font-size: 26px; font-weight: 800; fill: var(--text); }
  .c-sm { text-anchor: middle; font-size: 10px; fill: var(--text-2); }
  .legend { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 170px; display: flex; flex-direction: column; gap: 2px; }
  .lg { width: 100%; display: flex; align-items: center; gap: 10px; border: 0; background: none; border-radius: 10px; padding: 6px 8px; min-height: 44px; text-align: start; color: var(--text); }
  .lg.on { background: var(--surface-2); }
  .sw { width: 14px; height: 14px; border-radius: 4px; background: var(--b); flex: none; }
  .ln { flex: 1; display: flex; flex-direction: column; font-weight: 650; font-size: .9rem; }
  .ln small { color: var(--text-3); font-weight: 500; font-size: .72rem; }
  .lv { font-weight: 800; }
  .hbars { display: flex; flex-direction: column; gap: 4px; }
  .hb { display: grid; grid-template-columns: minmax(90px, 34%) 1fr auto; align-items: center; gap: 10px; border: 0; background: none; padding: 6px 2px; min-height: 40px; text-align: start; color: var(--text); border-radius: 8px; }
  .hb:hover, .hb:focus-visible { background: var(--surface-2); }
  .hl { display: flex; align-items: center; gap: 8px; font-size: .85rem; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .ht { height: 10px; background: var(--surface-2); border-radius: 999px; overflow: hidden; }
  .hf { display: block; height: 100%; background: var(--accent); border-start-end-radius: 4px; border-end-end-radius: 4px; }
  .hv { font-weight: 800; font-size: .9rem; min-width: 48px; text-align: end; }
  .hv small { color: var(--text-3); font-weight: 600; }
  .vbars { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 170px; padding-inline-start: 30px; margin-top: 6px; }
  /* gridlines sit exactly at 0 / 50 / 100 % of the bar area; labels in the left gutter */
  .grid { position: absolute; inset: 0 0 22px 30px; pointer-events: none; }
  .grid span { position: absolute; inset-inline: 0; border-top: 1px dashed var(--line); height: 0; font-size: .65rem; color: var(--text-3); }
  .grid span { text-indent: -30px; line-height: 0; }
  .vb { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; align-items: center; border: 0; background: none; padding: 0; gap: 6px; position: relative; }
  .col { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
  .fill { width: min(26px, 70%); background: var(--accent); border-radius: 4px 4px 0 0; transition: opacity .15s; }
  .vb.dim .fill { opacity: .35; }
  .wl { font-size: .66rem; color: var(--text-2); white-space: nowrap; height: 16px; }
  .glist { list-style: none; margin: 0; padding: 0; }
  .grow { width: 100%; display: flex; align-items: center; gap: 14px; border: 0; background: none; border-bottom: 1px solid var(--line); padding: 10px 2px; text-align: start; color: var(--text); min-height: 52px; }
  .gt { flex: 1; min-width: 0; display: flex; flex-direction: column; font-weight: 700; }
  .gt small { color: var(--text-2); font-weight: 500; font-size: .78rem; }
  .gs { display: flex; flex-direction: column; align-items: center; font-weight: 800; min-width: 42px; }
  .gs small { color: var(--text-3); font-size: .66rem; font-weight: 600; }
  .tbtn { margin: 16px auto 0; display: flex; }
  .tablecard { margin-top: 12px; overflow-x: auto; padding: 6px 10px; }
  table { width: 100%; border-collapse: collapse; font-size: .88rem; }
  th { text-align: start; color: var(--text-2); font-weight: 650; font-size: .78rem; padding: 8px 6px; border-bottom: 1px solid var(--line); }
  td { padding: 8px 6px; border-bottom: 1px solid var(--line); }
  td.num { font-weight: 700; }
</style>
